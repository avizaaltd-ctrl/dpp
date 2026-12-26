<?php
declare(strict_types=1);

// Front controller for IONOS Shared Hosting (Apache + PHP 8).
// Resolves backend-php/src/bootstrap.php whether deployed inside /dpp/public/api.php
// (with sibling /dpp/backend-php/) or directly inside backend-php/public/api.php.
$bootstrapCandidates = [
    dirname(__DIR__) . '/backend-php/src/bootstrap.php',
    dirname(__DIR__) . '/src/bootstrap.php',
];

$bootstrapPath = null;
foreach ($bootstrapCandidates as $candidate) {
    if (is_file($candidate)) {
        $bootstrapPath = $candidate;
        break;
    }
}

if ($bootstrapPath === null) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'BOOTSTRAP_MISSING', 'message' => 'Cannot locate backend-php/src/bootstrap.php']);
    exit;
}

require_once $bootstrapPath;

// Collect normalized lowercase headers (handles IONOS Apache/CGI Authorization stripping)
$headers = [];
if (function_exists('getallheaders')) {
    foreach (getallheaders() as $k => $v) {
        $headers[strtolower((string) $k)] = (string) $v;
    }
}
foreach ($_SERVER as $k => $v) {
    if (str_starts_with($k, 'HTTP_')) {
        $name = strtolower(str_replace('_', '-', substr($k, 5)));
        if (!isset($headers[$name])) {
            $headers[$name] = (string) $v;
        }
    }
}
if (!isset($headers['authorization'])) {
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $headers['authorization'] = (string) $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $headers['authorization'] = (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$requestUri = (string) ($_SERVER['REQUEST_URI'] ?? '/');

// Parse JSON body or multipart form POST fields
$jsonBody = [];
$uploadedFile = null;
$contentType = strtolower($headers['content-type'] ?? '');

if (str_contains($contentType, 'application/json')) {
    $raw = (string) file_get_contents('php://input');
    $decoded = json_decode($raw, true);
    if (is_array($decoded)) {
        $jsonBody = $decoded;
    }
} elseif (!empty($_POST) || !empty($_FILES)) {
    $jsonBody = $_POST;
    if (!empty($_FILES['file']) && is_array($_FILES['file']) && ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
        $tmpName = (string) $_FILES['file']['tmp_name'];
        $bytes = is_uploaded_file($tmpName) ? (string) file_get_contents($tmpName) : '';
        $uploadedFile = [
            'name' => (string) ($_FILES['file']['name'] ?? 'datasheet.pdf'),
            'bytes' => $bytes,
        ];
    }
}

$app = \AvizaaDpp\bootstrapApp();
$response = $app['router']->handle($method, $requestUri, $headers, $_GET, $jsonBody, $uploadedFile);

http_response_code($response['status']);
foreach ($response['headers'] as $name => $value) {
    header("$name: $value");
}
echo $response['body'];
