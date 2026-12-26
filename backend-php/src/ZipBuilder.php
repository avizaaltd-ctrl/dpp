<?php
declare(strict_types=1);

namespace AvizaaDpp;

/**
 * Zero-dependency pure-PHP PKZIP (STORE method 0) archive builder.
 * Works on any IONOS shared server even if ext-zip is disabled.
 */
final class ZipBuilder
{
    /** @param list<array{name:string,data:string}> $entries */
    public static function build(array $entries): string
    {
        $localParts = '';
        $centralParts = '';
        $offset = 0;

        foreach ($entries as $entry) {
            $name = ltrim($entry['name'], '/');
            $data = $entry['data'];
            $nameLen = strlen($name);
            $dataLen = strlen($data);
            $crc = crc32($data);

            // Local file header (30 bytes)
            $localHeader = pack(
                'VvvvvvVVVvv',
                0x04034b50,
                20,     // version needed
                0x0800, // UTF-8 filename flag
                0,      // STORE
                0,
                0,
                $crc,
                $dataLen,
                $dataLen,
                $nameLen,
                0
            );
            $localParts .= $localHeader . $name . $data;

            // Central directory header (46 bytes)
            $centralHeader = pack(
                'VvvvvvvVVVvvvvvVV',
                0x02014b50,
                20,
                20,
                0x0800,
                0,
                0,
                0,
                $crc,
                $dataLen,
                $dataLen,
                $nameLen,
                0,
                0,
                0,
                0,
                0,
                $offset
            );
            $centralParts .= $centralHeader . $name;
            $offset += 30 + $nameLen + $dataLen;
        }

        $count = count($entries);
        $centralLen = strlen($centralParts);
        $eocd = pack(
            'VvvvvVVv',
            0x06054b50,
            0,
            0,
            $count,
            $count,
            $centralLen,
            $offset,
            0
        );

        return $localParts . $centralParts . $eocd;
    }
}
