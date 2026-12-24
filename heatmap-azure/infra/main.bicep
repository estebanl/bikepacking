// Ride Heatmap on Azure — near-zero cost, no secrets in the repo.
//
//   Static Web App (Free)  : page + managed API (Node); verifies tokens from
//                            the sign-in service below.
//   Sign-in Function App   : small OAuth server, Google is the only login,
//                            invite-only (riders table). Own storage + vault.
//   Function App (Flex)    : Python worker, managed identity. HTTP-only
//                            (no idle storage polling); invoked by Logic Apps
//                            for the morning refresh and on-demand queue drain.
//   Storage (private)      : queue "jobs", table "profiles", blobs for tracks,
//                            heatmaps and the public wrap key.
//   Key Vault (RBAC)       : one secret per rider's Garmin key + an RSA key the
//                            API uses to encrypt keys before they leave it.
//
// Deployed by GitHub Actions (.github/workflows/heatmap-azure.yml). The CI
// identities themselves live in ci-identity.bicep, applied once by an Owner.

@description('Region for storage, Key Vault and the Function App.')
param location string = resourceGroup().location

@description('Region for the Static Web App (Free tier is offered in a few regions only).')
@allowed(['centralus', 'eastus2', 'westus2', 'westeurope', 'eastasia'])
param swaLocation string = 'eastus2'

@description('Google OAuth client ID (public). Its secret goes in the sign-in Key Vault as google-client-secret (setup-google.sh).')
param googleClientId string = ''

@description('Extra site origins allowed to sign in, comma-separated (custom domain, http://localhost:4280 for local runs).')
param siteExtraOrigins string = 'https://heatmap.estebanlopez.ca'

@description('owner/repo whose heatmap-azure.yml workflow on main may get test-rider tokens for the live end-to-end test. Empty = off.')
param githubRepository string = ''

@description('Public URL of the MCP connector endpoint (its token audience). Empty = https://<function-app-host>/mcp.')
param mcpResourceUrl string = ''

param prefix string = 'heatmap'

var suffix = take(uniqueString(resourceGroup().id), 6)
var tags = { app: 'ride-heatmap' }

// Host names are derived from the app names (not read from the resources), so
// the sign-in app and the MCP app can each name the other without a cycle.
var mcpAppName = 'func-${prefix}-mcp-${suffix}'
var authAppName = 'func-${prefix}-auth-${suffix}'
var mcpUrl = empty(mcpResourceUrl) ? 'https://${mcpAppName}.azurewebsites.net/mcp' : mcpResourceUrl
var authIssuer = 'https://${authAppName}.azurewebsites.net'
var siteOrigins = concat(['https://${swa.properties.defaultHostname}'], filter(map(split(siteExtraOrigins, ','), o => trim(o)), o => !empty(o)))
var apiAudience = 'https://${swa.properties.defaultHostname}/api'
// Test rider for the live end-to-end test; real rider ids are sha256 hashes.
var e2eRiderUid = '00000000000000000000000000000e2e'

// ---------------------------------------------------------------- storage
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'st${prefix}${suffix}'
  location: location
  tags: tags
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    // The SWA Free managed API cannot use a managed identity, so it needs a
    // connection string. Everything else uses Entra auth.
    allowSharedKeyAccess: true
  }
}

resource blobSvc 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource containers 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = [for c in ['deployment', 'tracks', 'heatmaps', 'config']: {
  parent: blobSvc
  name: c
  properties: { publicAccess: 'None' }
}]

resource queueSvc 'Microsoft.Storage/storageAccounts/queueServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource jobsQueue 'Microsoft.Storage/storageAccounts/queueServices/queues@2023-05-01' = {
  parent: queueSvc
  name: 'jobs'
}

resource tableSvc 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource profilesTable 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableSvc
  name: 'profiles'
}

// ---------------------------------------------------------------- key vault
resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-${prefix}-${suffix}'
  location: location
  tags: tags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    publicNetworkAccess: 'Enabled'
  }
}

// RSA key the API encrypts Garmin keys with (it only ever sees the public half).
resource wrapKey 'Microsoft.KeyVault/vaults/keys@2023-07-01' = {
  parent: vault
  name: 'garmin-wrap'
  properties: {
    kty: 'RSA'
    keySize: 2048
    keyOps: ['encrypt', 'decrypt']
  }
}

// ---------------------------------------------------------------- monitoring
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${prefix}-${suffix}'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    workspaceCapping: { dailyQuotaGb: json('0.1') }   // stays inside the free 5 GB/month
  }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${prefix}-${suffix}'
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
  }
}

// ---------------------------------------------------------------- function app (Flex Consumption)
resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'plan-${prefix}-${suffix}'
  location: location
  tags: tags
  kind: 'functionapp'
  sku: { name: 'FC1', tier: 'FlexConsumption' }
  properties: { reserved: true }
}

resource worker 'Microsoft.Web/sites@2024-04-01' = {
  name: 'func-${prefix}-${suffix}'
  location: location
  tags: tags
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${storage.properties.primaryEndpoints.blob}deployment'
          authentication: { type: 'SystemAssignedIdentity' }
        }
      }
      scaleAndConcurrency: {
        maximumInstanceCount: 40
        instanceMemoryMB: 2048
      }
      runtime: { name: 'python', version: '3.12' }
    }
    siteConfig: {
      minTlsVersion: '1.2'
      appSettings: [
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
        { name: 'STORAGE_ACCOUNT_NAME', value: storage.name }
        { name: 'KEY_VAULT_URI', value: vault.properties.vaultUri }
        { name: 'WRAP_KEY_NAME', value: wrapKey.name }
      ]
    }
  }
}

// ---------------------------------------------------------------- static web app (Free)
resource swa 'Microsoft.Web/staticSites@2023-12-01' = {
  name: 'swa-${prefix}-${suffix}'
  location: swaLocation
  tags: tags
  sku: { name: 'Free', tier: 'Free' }
  properties: {
    stagingEnvironmentPolicy: 'Disabled'
    allowConfigFileUpdates: true
  }
}

resource swaSettings 'Microsoft.Web/staticSites/config@2023-12-01' = {
  parent: swa
  name: 'appsettings'
  properties: {
    STORAGE_CONNECTION: 'DefaultEndpointsProtocol=https;AccountName=${storage.name};AccountKey=${storage.listKeys().keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
    // Managed API telemetry (requests, failures, exceptions) into the same App Insights.
    APPLICATIONINSIGHTS_CONNECTION_STRING: insights.properties.ConnectionString
    AUTH_ISSUER: authIssuer
    AUTH_CLIENT_ID: 'heatmap-site'
    API_AUDIENCE: apiAudience
    MCP_URL: mcpUrl
    WORKER_WAKE_URL: listCallbackUrl('${wakeWorkerLogicApp.id}/triggers/manual', '2019-05-01').value
  }
}

// ---------------------------------------------------------------- MCP connector (separate, read-only)
// The connector is the only internet-facing HTTP endpoint outside the SWA, so it
// runs as its own Function App: its identity can only READ the tracks and
// heatmaps containers, and has no Key Vault, queue or table access. Its Functions
// host state and code package live in a storage account of its own.
resource mcpStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'st${prefix}mcp${suffix}'
  location: location
  tags: tags
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowSharedKeyAccess: false
  }
}

resource mcpBlobSvc 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: mcpStorage
  name: 'default'
}

resource mcpDeployContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: mcpBlobSvc
  name: 'deployment'
  properties: { publicAccess: 'None' }
}

resource mcpPlan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'plan-${prefix}-mcp-${suffix}'
  location: location
  tags: tags
  kind: 'functionapp'
  sku: { name: 'FC1', tier: 'FlexConsumption' }
  properties: { reserved: true }
}

resource mcpApp 'Microsoft.Web/sites@2024-04-01' = {
  name: mcpAppName
  location: location
  tags: tags
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: mcpPlan.id
    httpsOnly: true
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${mcpStorage.properties.primaryEndpoints.blob}deployment'
          authentication: { type: 'SystemAssignedIdentity' }
        }
      }
      scaleAndConcurrency: {
        maximumInstanceCount: 10
        instanceMemoryMB: 512
      }
      runtime: { name: 'python', version: '3.12' }
    }
    siteConfig: {
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      appSettings: [
        { name: 'AzureWebJobsStorage__accountName', value: mcpStorage.name }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
        { name: 'STORAGE_ACCOUNT_NAME', value: storage.name }
        { name: 'AUTH_ISSUER', value: authIssuer }
        { name: 'MCP_RESOURCE_URL', value: mcpResourceUrl }
      ]
    }
  }
}

// ---------------------------------------------------------------- sign-in service (separate)
// A small OAuth server: Google is its only login, the `riders` table is the
// allow-list, and it signs tokens with a non-exportable Key Vault key. It has
// no access to rider data; its tables and vault are its own.
resource authStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'st${prefix}auth${suffix}'
  location: location
  tags: tags
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowSharedKeyAccess: false
  }
}

resource authBlobSvc 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: authStorage
  name: 'default'
}

resource authDeployContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: authBlobSvc
  name: 'deployment'
  properties: { publicAccess: 'None' }
}

resource authTableSvc 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: authStorage
  name: 'default'
}

resource authTables 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = [for t in ['oauth', 'riders']: {
  parent: authTableSvc
  name: t
}]

resource authVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-${prefix}-auth-${suffix}'
  location: location
  tags: tags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    publicNetworkAccess: 'Enabled'
  }
}

resource signingKey 'Microsoft.KeyVault/vaults/keys@2023-07-01' = {
  parent: authVault
  name: 'oauth-signing'
  properties: {
    kty: 'RSA'
    keySize: 2048
    keyOps: ['sign', 'verify']
  }
}

resource authPlan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'plan-${prefix}-auth-${suffix}'
  location: location
  tags: tags
  kind: 'functionapp'
  sku: { name: 'FC1', tier: 'FlexConsumption' }
  properties: { reserved: true }
}

resource authApp 'Microsoft.Web/sites@2024-04-01' = {
  name: authAppName
  location: location
  tags: tags
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: authPlan.id
    httpsOnly: true
    keyVaultReferenceIdentity: 'SystemAssigned'
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${authStorage.properties.primaryEndpoints.blob}deployment'
          authentication: { type: 'SystemAssignedIdentity' }
        }
      }
      scaleAndConcurrency: {
        maximumInstanceCount: 10
        instanceMemoryMB: 512
      }
      runtime: { name: 'python', version: '3.12' }
    }
    siteConfig: {
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      // The site calls /token and /revoke from the browser.
      cors: { allowedOrigins: siteOrigins }
      appSettings: [
        { name: 'AzureWebJobsStorage__accountName', value: authStorage.name }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
        { name: 'AUTH_STORAGE_ACCOUNT', value: authStorage.name }
        { name: 'AUTH_KEY_VAULT_URI', value: authVault.properties.vaultUri }
        { name: 'AUTH_SIGNING_KEY', value: signingKey.name }
        { name: 'AUTH_ISSUER', value: authIssuer }
        { name: 'MCP_RESOURCE_URL', value: mcpUrl }
        { name: 'API_AUDIENCE', value: apiAudience }
        { name: 'SITE_REDIRECT_URIS', value: join(map(siteOrigins, o => '${o}/'), ',') }
        { name: 'GOOGLE_CLIENT_ID', value: googleClientId }
        { name: 'GOOGLE_CLIENT_SECRET', value: '@Microsoft.KeyVault(VaultName=${authVault.name};SecretName=google-client-secret)' }
        { name: 'E2E_WORKFLOW_REF', value: empty(githubRepository) ? '' : '${githubRepository}/.github/workflows/heatmap-azure.yml@refs/heads/main' }
        { name: 'E2E_RIDER_UID', value: empty(githubRepository) ? '' : e2eRiderUid }
      ]
    }
  }
}

// ---------------------------------------------------------------- schedulers & async queue wake-up (Logic Apps Consumption)
// Replacing Functions timer/queue triggers with HTTP triggers invoked by
// Consumption Logic Apps eliminates ~10s background storage polling while
// keeping the Function Apps scaled to zero. Function keys are passed via
// securestring parameters and HTTP action secureData so they are never logged.
resource dailyRefreshLogicApp 'Microsoft.Logic/workflows@2019-05-01' = {
  name: 'logic-${prefix}-refresh-${suffix}'
  location: location
  tags: tags
  properties: {
    state: 'Enabled'
    definition: {
      '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#'
      contentVersion: '1.0.0.0'
      parameters: {
        workerKey: { type: 'securestring' }
      }
      triggers: {
        Recurrence: {
          type: 'Recurrence'
          recurrence: {
            frequency: 'Day'
            interval: 1
            timeZone: 'UTC'
            schedule: {
              hours: [11]
              minutes: [0]
            }
          }
        }
      }
      actions: {
        Call_Morning_Refresh: {
          type: 'Http'
          inputs: {
            method: 'POST'
            uri: 'https://${worker.properties.defaultHostName}/api/morning-refresh'
            headers: {
              'x-functions-key': '@parameters(\'workerKey\')'
            }
            retryPolicy: { type: 'none' }
          }
          runtimeConfiguration: {
            secureData: {
              properties: ['inputs', 'outputs']
            }
          }
        }
      }
    }
    parameters: {
      workerKey: {
        value: listKeys('${worker.id}/host/default', '2024-04-01').functionKeys.default
      }
    }
  }
}

resource dailyCleanupLogicApp 'Microsoft.Logic/workflows@2019-05-01' = {
  name: 'logic-${prefix}-cleanup-${suffix}'
  location: location
  tags: tags
  properties: {
    state: 'Enabled'
    definition: {
      '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#'
      contentVersion: '1.0.0.0'
      parameters: {
        authKey: { type: 'securestring' }
      }
      triggers: {
        Recurrence: {
          type: 'Recurrence'
          recurrence: {
            frequency: 'Day'
            interval: 1
            timeZone: 'UTC'
            schedule: {
              hours: [3]
              minutes: [30]
            }
          }
        }
      }
      actions: {
        Call_Auth_Cleanup: {
          type: 'Http'
          inputs: {
            method: 'POST'
            uri: 'https://${authApp.properties.defaultHostName}/internal/cleanup'
            headers: {
              'x-functions-key': '@parameters(\'authKey\')'
            }
            retryPolicy: { type: 'none' }
          }
          runtimeConfiguration: {
            secureData: {
              properties: ['inputs', 'outputs']
            }
          }
        }
      }
    }
    parameters: {
      authKey: {
        value: listKeys('${authApp.id}/host/default', '2024-04-01').functionKeys.default
      }
    }
  }
}

// Receives an empty POST from the SWA API after enqueueing a job, returns 202
// immediately, and calls the worker's /api/drain endpoint asynchronously.
resource wakeWorkerLogicApp 'Microsoft.Logic/workflows@2019-05-01' = {
  name: 'logic-${prefix}-wake-${suffix}'
  location: location
  tags: tags
  properties: {
    state: 'Enabled'
    definition: {
      '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#'
      contentVersion: '1.0.0.0'
      parameters: {
        workerKey: { type: 'securestring' }
      }
      triggers: {
        manual: {
          type: 'Request'
          kind: 'Http'
          inputs: {}
        }
      }
      actions: {
        Drain_Jobs_Queue: {
          type: 'Http'
          inputs: {
            method: 'POST'
            uri: 'https://${worker.properties.defaultHostName}/api/drain'
            headers: {
              'x-functions-key': '@parameters(\'workerKey\')'
            }
            retryPolicy: { type: 'none' }
          }
          runtimeConfiguration: {
            secureData: {
              properties: ['inputs', 'outputs']
            }
          }
        }
      }
    }
    parameters: {
      workerKey: {
        value: listKeys('${worker.id}/host/default', '2024-04-01').functionKeys.default
      }
    }
  }
}

// ---------------------------------------------------------------- RBAC for the worker identity
// Every role this template assigns. ci-access.bicep reads the same file to
// limit which roles the CI identity may assign, so add new ones here.
var roles = loadJsonContent('roles.json')

resource storageRoles 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for r in [roles.blobOwner, roles.queueContributor, roles.tableContributor]: {
  scope: storage
  name: guid(storage.id, worker.id, r)
  properties: {
    principalId: worker.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', r)
  }
}]

resource vaultRoles 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for r in [roles.kvSecretsOfficer, roles.kvCryptoUser]: {
  scope: vault
  name: guid(vault.id, worker.id, r)
  properties: {
    principalId: worker.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', r)
  }
}]

// ---------------------------------------------------------------- RBAC for the MCP identity
// Read-only, and only on the two containers the tools read.
resource mcpReadRoles 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for c in ['tracks', 'heatmaps']: {
  scope: containers[indexOf(['deployment', 'tracks', 'heatmaps', 'config'], c)]
  name: guid(storage.id, c, mcpApp.id, roles.blobReader)
  properties: {
    principalId: mcpApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.blobReader)
  }
}]

// Its own host storage (leases, keys, code package): blob owner there only.
resource mcpHostRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: mcpStorage
  name: guid(mcpStorage.id, mcpApp.id, roles.blobOwner)
  properties: {
    principalId: mcpApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.blobOwner)
  }
}

// ---------------------------------------------------------------- RBAC for the sign-in identity
// Its own storage only (host state, code package, oauth + riders tables), and
// its own vault (sign with the token key, read the Google client secret).
resource authStorageRoles 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for r in [roles.blobOwner, roles.tableContributor]: {
  scope: authStorage
  name: guid(authStorage.id, authApp.id, r)
  properties: {
    principalId: authApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', r)
  }
}]

resource authVaultRoles 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for r in [roles.kvCryptoUser, roles.kvSecretsUser]: {
  scope: authVault
  name: guid(authVault.id, authApp.id, r)
  properties: {
    principalId: authApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', r)
  }
}]

output swaName string = swa.name
output swaHostname string = swa.properties.defaultHostname
output functionAppName string = worker.name
output mcpFunctionAppName string = mcpApp.name
output mcpUrl string = mcpUrl
output authFunctionAppName string = authApp.name
output authUrl string = authIssuer
output authStorageName string = authStorage.name
output authKeyVaultName string = authVault.name
output storageName string = storage.name
output keyVaultName string = vault.name
output wakeLogicAppName string = wakeWorkerLogicApp.name
output tenantId string = subscription().tenantId
output subscriptionId string = subscription().subscriptionId
// Managed identities main.bicep assigns roles to. bootstrap-ci.sh pins the CI
// identity's role-assignment rights to exactly these principals.
output roleAssigneePrincipalIds array = [worker.identity.principalId, mcpApp.identity.principalId, authApp.identity.principalId]
