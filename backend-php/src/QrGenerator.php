<?php
declare(strict_types=1);

namespace AvizaaDpp;

use RuntimeException;

/**
 * Self-contained ISO/IEC 18004 QR Code SVG encoder (Byte Mode, Error Correction Level M,
 * Versions 1–10 supporting up to 213-byte GS1 Digital Link URLs) with zero external libraries.
 */
final class QrGenerator
{
    /** Version -> [totalCodewords, ecCodewordsPerBlock, numBlocks, alignmentCoords] */
    private const VERSION_TABLE = [
        1  => [26,  10, 1, []],
        2  => [44,  16, 1, [6, 18]],
        3  => [70,  26, 1, [6, 22]],
        4  => [100, 18, 2, [6, 26]],
        5  => [134, 24, 2, [6, 30]],
        6  => [172, 16, 4, [6, 34]],
        7  => [196, 18, 4, [6, 22, 38]],
        8  => [242, 22, 4, [6, 24, 42]],
        9  => [292, 22, 5, [6, 26, 46]],
        10 => [346, 26, 5, [6, 28, 50]],
    ];

    /** Precomputed 15-bit BCH format strings for EC Level M (00) and masks 0..7 */
    private const FORMAT_BITS_M = [
        0 => 0x5412,
        1 => 0x5125,
        2 => 0x5E7C,
        3 => 0x5B4B,
        4 => 0x45F9,
        5 => 0x40CE,
        6 => 0x4F97,
        7 => 0x4AA0,
    ];

    /** Precomputed 18-bit BCH version strings for versions 7..10 */
    private const VERSION_BITS = [
        7  => 0x07C94,
        8  => 0x085BC,
        9  => 0x09A99,
        10 => 0x0A4D3,
    ];

    public static function renderSvg(string $data, int $sizePx = 320): string
    {
        $matrix = self::encodeMatrix($data);
        $n = count($matrix);
        $quiet = 4;
        $total = $n + ($quiet * 2);

        $paths = [];
        for ($r = 0; $r < $n; $r++) {
            for ($c = 0; $c < $n; $c++) {
                if ($matrix[$r][$c] === 1) {
                    $x = $c + $quiet;
                    $y = $r + $quiet;
                    $paths[] = "M{$x},{$y}h1v1h-1z";
                }
            }
        }
        $d = implode('', $paths);
        return sprintf(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" shape-rendering="crispEdges"><rect width="100%%" height="100%%" fill="#ffffff"/><path fill="#0b2532" d="%s"/></svg>',
            $total,
            $total,
            $sizePx,
            $sizePx,
            $d
        );
    }

    /** @return list<list<int>> */
    public static function encodeMatrix(string $data): array
    {
        $bytes = array_values(unpack('C*', $data) ?: []);
        $len = count($bytes);

        $version = 0;
        $dataCodewordsTotal = 0;
        foreach (self::VERSION_TABLE as $v => [$totalCw, $ecPerBlock, $blocks]) {
            $dcw = $totalCw - ($ecPerBlock * $blocks);
            $headerBits = $v >= 10 ? 20 : 12; // 4 mode + (8 or 16) char count
            $capacityBytes = intdiv(($dcw * 8) - $headerBits, 8);
            if ($len <= $capacityBytes) {
                $version = $v;
                $dataCodewordsTotal = $dcw;
                break;
            }
        }
        if ($version === 0) {
            throw new RuntimeException('GS1 URI exceeds maximum supported QR length (213 bytes).');
        }

        [, $ecPerBlock, $numBlocks, $alignCoords] = self::VERSION_TABLE[$version];

        // 1. Build bit stream (Byte mode = 0100)
        $bits = [0, 1, 0, 0];
        $countBits = $version >= 10 ? 16 : 8;
        for ($i = $countBits - 1; $i >= 0; $i--) {
            $bits[] = ($len >> $i) & 1;
        }
        foreach ($bytes as $b) {
            for ($i = 7; $i >= 0; $i--) {
                $bits[] = ($b >> $i) & 1;
            }
        }

        $maxBits = $dataCodewordsTotal * 8;
        $terminator = min(4, $maxBits - count($bits));
        for ($i = 0; $i < $terminator; $i++) {
            $bits[] = 0;
        }
        while (count($bits) % 8 !== 0) {
            $bits[] = 0;
        }

        $dataCodewords = [];
        for ($i = 0; $i < count($bits); $i += 8) {
            $val = 0;
            for ($j = 0; $j < 8; $j++) {
                $val = ($val << 1) | $bits[$i + $j];
            }
            $dataCodewords[] = $val;
        }
        $padBytes = [0xEC, 0x11];
        $padIdx = 0;
        while (count($dataCodewords) < $dataCodewordsTotal) {
            $dataCodewords[] = $padBytes[$padIdx % 2];
            $padIdx++;
        }

        // 2. Split into blocks + Reed-Solomon EC + interleave
        $shortBlockLen = intdiv($dataCodewordsTotal, $numBlocks);
        $numLongBlocks = $dataCodewordsTotal % $numBlocks;
        $numShortBlocks = $numBlocks - $numLongBlocks;

        $dataBlocks = [];
        $ecBlocks = [];
        $offset = 0;
        for ($b = 0; $b < $numBlocks; $b++) {
            $blockLen = $shortBlockLen + ($b >= $numShortBlocks ? 1 : 0);
            $slice = array_slice($dataCodewords, $offset, $blockLen);
            $offset += $blockLen;
            $dataBlocks[] = $slice;
            $ecBlocks[] = self::rsCompute($slice, $ecPerBlock);
        }

        $finalCodewords = [];
        $maxBlockLen = $shortBlockLen + ($numLongBlocks > 0 ? 1 : 0);
        for ($i = 0; $i < $maxBlockLen; $i++) {
            for ($b = 0; $b < $numBlocks; $b++) {
                if (isset($dataBlocks[$b][$i])) {
                    $finalCodewords[] = $dataBlocks[$b][$i];
                }
            }
        }
        for ($i = 0; $i < $ecPerBlock; $i++) {
            for ($b = 0; $b < $numBlocks; $b++) {
                $finalCodewords[] = $ecBlocks[$b][$i];
            }
        }

        // 3. Allocate matrix & draw fixed function patterns
        $size = 17 + (4 * $version);
        $matrix = array_fill(0, $size, array_fill(0, $size, 0));
        $isFunc = array_fill(0, $size, array_fill(0, $size, false));

        self::placeFinder($matrix, $isFunc, 0, 0);
        self::placeFinder($matrix, $isFunc, 0, $size - 7);
        self::placeFinder($matrix, $isFunc, $size - 7, 0);

        // Timing patterns
        for ($i = 8; $i < $size - 8; $i++) {
            $bit = ($i % 2 === 0) ? 1 : 0;
            $matrix[6][$i] = $bit;
            $isFunc[6][$i] = true;
            $matrix[$i][6] = $bit;
            $isFunc[$i][6] = true;
        }

        // Alignment patterns
        foreach ($alignCoords as $r) {
            foreach ($alignCoords as $c) {
                if ($isFunc[$r][$c]) {
                    continue;
                }
                for ($dr = -2; $dr <= 2; $dr++) {
                    for ($dc = -2; $dc <= 2; $dc++) {
                        $dist = max(abs($dr), abs($dc));
                        $matrix[$r + $dr][$c + $dc] = ($dist === 2 || $dist === 0) ? 1 : 0;
                        $isFunc[$r + $dr][$c + $dc] = true;
                    }
                }
            }
        }

        // Reserve format info + dark module
        for ($i = 0; $i <= 8; $i++) {
            if ($i !== 6) {
                $isFunc[8][$i] = true;
                $isFunc[$i][8] = true;
            }
        }
        for ($i = $size - 8; $i < $size; $i++) {
            $isFunc[8][$i] = true;
            $isFunc[$i][8] = true;
        }
        $matrix[$size - 8][8] = 1;
        $isFunc[$size - 8][8] = true;

        // Reserve & write version info for versions 7..10
        if ($version >= 7 && isset(self::VERSION_BITS[$version])) {
            $vbits = self::VERSION_BITS[$version];
            for ($i = 0; $i < 18; $i++) {
                $bit = ($vbits >> $i) & 1;
                $a = intdiv($i, 3);
                $b = ($size - 11) + ($i % 3);
                $matrix[$a][$b] = $bit;
                $isFunc[$a][$b] = true;
                $matrix[$b][$a] = $bit;
                $isFunc[$b][$a] = true;
            }
        }

        // 4. Place data bits in zigzag columns
        $allBits = [];
        foreach ($finalCodewords as $cw) {
            for ($i = 7; $i >= 0; $i--) {
                $allBits[] = ($cw >> $i) & 1;
            }
        }
        $bitIdx = 0;
        $upward = true;
        for ($col = $size - 1; $col >= 1; $col -= 2) {
            if ($col === 6) {
                $col--;
            }
            for ($i = 0; $i < $size; $i++) {
                $row = $upward ? ($size - 1 - $i) : $i;
                for ($dx = 0; $dx < 2; $dx++) {
                    $c = $col - $dx;
                    if (!$isFunc[$row][$c]) {
                        $matrix[$row][$c] = $allBits[$bitIdx++] ?? 0;
                    }
                }
            }
            $upward = !$upward;
        }

        // 5. Apply mask 0 (or pick lowest penalty across masks 0..7)
        $bestMask = 0;
        $bestScore = PHP_INT_MAX;
        $bestMatrix = $matrix;

        for ($mask = 0; $mask < 8; $mask++) {
            $cand = $matrix;
            for ($r = 0; $r < $size; $r++) {
                for ($c = 0; $c < $size; $c++) {
                    if (!$isFunc[$r][$c] && self::maskBit($mask, $r, $c)) {
                        $cand[$r][$c] ^= 1;
                    }
                }
            }
            self::writeFormatBits($cand, $mask);
            $score = self::penaltyScore($cand);
            if ($score < $bestScore) {
                $bestScore = $score;
                $bestMask = $mask;
                $bestMatrix = $cand;
            }
        }

        self::writeFormatBits($bestMatrix, $bestMask);
        return $bestMatrix;
    }

    /**
     * @param list<list<int>> $m
     * @param list<list<bool>> $f
     */
    private static function placeFinder(array &$m, array &$f, int $top, int $left): void
    {
        $size = count($m);
        for ($dr = -1; $dr <= 7; $dr++) {
            for ($dc = -1; $dc <= 7; $dc++) {
                $r = $top + $dr;
                $c = $left + $dc;
                if ($r < 0 || $r >= $size || $c < 0 || $c >= $size) {
                    continue;
                }
                $inBorder = ($dr === 0 || $dr === 6 || $dc === 0 || $dc === 6) && $dr >= 0 && $dr <= 6 && $dc >= 0 && $dc <= 6;
                $inCenter = $dr >= 2 && $dr <= 4 && $dc >= 2 && $dc <= 4;
                $m[$r][$c] = ($inBorder || $inCenter) ? 1 : 0;
                $f[$r][$c] = true;
            }
        }
    }

    private static function maskBit(int $mask, int $r, int $c): bool
    {
        return match ($mask) {
            0 => (($r + $c) % 2) === 0,
            1 => ($r % 2) === 0,
            2 => ($c % 3) === 0,
            3 => (($r + $c) % 3) === 0,
            4 => ((intdiv($r, 2) + intdiv($c, 3)) % 2) === 0,
            5 => ((($r * $c) % 2) + (($r * $c) % 3)) === 0,
            6 => (((($r * $c) % 2) + (($r * $c) % 3)) % 2) === 0,
            default => (((($r + $c) % 2) + (($r * $c) % 3)) % 2) === 0,
        };
    }

    /** @param list<list<int>> $m */
    private static function writeFormatBits(array &$m, int $mask): void
    {
        $size = count($m);
        $bits = self::FORMAT_BITS_M[$mask];
        for ($i = 0; $i < 6; $i++) {
            $m[8][$i] = ($bits >> (14 - $i)) & 1;
        }
        $m[8][7] = ($bits >> 8) & 1;
        $m[8][8] = ($bits >> 7) & 1;
        $m[7][8] = ($bits >> 6) & 1;
        for ($i = 9; $i < 15; $i++) {
            $m[14 - $i][8] = ($bits >> (14 - $i)) & 1;
        }
        for ($i = 0; $i < 8; $i++) {
            $m[8][$size - 1 - $i] = ($bits >> $i) & 1;
        }
        for ($i = 8; $i < 15; $i++) {
            $m[$size - 15 + $i][8] = ($bits >> $i) & 1;
        }
        $m[$size - 8][8] = 1;
    }

    /** @param list<list<int>> $m */
    private static function penaltyScore(array $m): int
    {
        $size = count($m);
        $score = 0;
        for ($r = 0; $r < $size; $r++) {
            $run = 1;
            for ($c = 1; $c < $size; $c++) {
                if ($m[$r][$c] === $m[$r][$c - 1]) {
                    $run++;
                } else {
                    if ($run >= 5) {
                        $score += 3 + ($run - 5);
                    }
                    $run = 1;
                }
            }
            if ($run >= 5) {
                $score += 3 + ($run - 5);
            }
        }
        for ($c = 0; $c < $size; $c++) {
            $run = 1;
            for ($r = 1; $r < $size; $r++) {
                if ($m[$r][$c] === $m[$r - 1][$c]) {
                    $run++;
                } else {
                    if ($run >= 5) {
                        $score += 3 + ($run - 5);
                    }
                    $run = 1;
                }
            }
            if ($run >= 5) {
                $score += 3 + ($run - 5);
            }
        }
        return $score;
    }

    /**
     * Reed-Solomon error correction over GF(256) with primitive polynomial 0x11D.
     * @param list<int> $data
     * @return list<int>
     */
    private static function rsCompute(array $data, int $degree): array
    {
        $gen = [1];
        $root = 1;
        for ($i = 0; $i < $degree; $i++) {
            $next = array_fill(0, count($gen) + 1, 0);
            for ($j = 0; $j < count($gen); $j++) {
                $next[$j] ^= $gen[$j];
                $next[$j + 1] ^= self::gfMul($gen[$j], $root);
            }
            $gen = $next;
            $root = self::gfMul($root, 2);
        }

        $rem = array_fill(0, $degree, 0);
        foreach ($data as $byte) {
            $factor = $byte ^ array_shift($rem);
            $rem[] = 0;
            for ($i = 0; $i < $degree; $i++) {
                $rem[$i] ^= self::gfMul($gen[$i + 1], $factor);
            }
        }
        return $rem;
    }

    private static function gfMul(int $x, int $y): int
    {
        $z = 0;
        for ($i = 7; $i >= 0; $i--) {
            $z = ($z << 1) ^ ((($z >> 7) & 1) * 0x11D);
            $z ^= ((($y >> $i) & 1) * $x);
        }
        return $z;
    }
}
