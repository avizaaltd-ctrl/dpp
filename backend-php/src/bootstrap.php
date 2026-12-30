<?php
declare(strict_types=1);

namespace AvizaaDpp;

require_once __DIR__ . '/Env.php';
require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/Security.php';
require_once __DIR__ . '/Catalog.php';
require_once __DIR__ . '/GapReport.php';
require_once __DIR__ . '/ReportExporter.php';
require_once __DIR__ . '/QrGenerator.php';
require_once __DIR__ . '/ZipBuilder.php';
require_once __DIR__ . '/LlmClient.php';
require_once __DIR__ . '/PassportRepo.php';
require_once __DIR__ . '/PlatformHandler.php';
require_once __DIR__ . '/Router.php';

/**
 * Bootstraps all zero-dependency PHP 8 services for IONOS Shared Hosting.
 *
 * @param array<string, string> $envOverrides
 * @return array{env:Env,db:Database,catalog:Catalog,repo:PassportRepo,llm:LlmClient,router:Router}
 */
function bootstrapApp(?string $envPath = null, array $envOverrides = [], bool $initSchema = false): array
{
    $resolvedEnv = $envPath ?? (dirname(__DIR__) . '/.env');
    $env = new Env($resolvedEnv, $envOverrides);
    $db = new Database($env);
    if ($initSchema) {
        $db->initializeSchema();
    }
    $catalog = new Catalog($db->pdo);
    $repo = new PassportRepo($db->pdo, $catalog, $db->dialect);
    $llm = new LlmClient($env);
    $router = new Router($env, $db, $catalog, $repo, $llm);

    return [
        'env' => $env,
        'db' => $db,
        'catalog' => $catalog,
        'repo' => $repo,
        'llm' => $llm,
        'router' => $router,
    ];
}
