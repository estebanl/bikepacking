// GitHub Actions identities for the Ride Heatmap resource group.
//
// The one part of the infrastructure CI can't deploy itself, because it
// grants CI its own permissions. Apply it once, as an Owner of the resource
// group, with ../bootstrap-ci.sh. Re-run it only when this file or roles.json
// changes. Everything else (main.bicep) is deployed by CI.
//
//   deploy identity : federated to pushes on the main branch.
//                     Contributor on this resource group, plus Role Based
//                     Access Control Administrator limited by a condition to
//                     the data roles main.bicep assigns (roles.json), and only
//                     to service principals (the apps' managed identities).
//                     It can't assign Owner, Contributor, User Access
//                     Administrator or RBAC Administrator, so it can't widen
//                     its own access.
//   plan identity   : federated to pull requests from this repository.
//                     Read-only, plus the what-if and validate actions, so a
//                     PR can preview infrastructure changes but not make them.

@description('GitHub repository allowed to sign in via OIDC, as owner/name.')
param githubRepo string

@description('Branch whose pushes may deploy.')
param githubBranch string = 'main'

param prefix string = 'heatmap'
param location string = resourceGroup().location

// Same suffix as main.bicep, so names match the resources it already created.
var suffix = take(uniqueString(resourceGroup().id), 6)
var tags = { app: 'ride-heatmap' }

var builtIn = {
  contributor: 'b24988ac-6180-42a0-ab88-20f7382dd24c'
  rbacAdmin: 'f58310d9-a9f6-439a-9e8d-f62e7b41a168' // Role Based Access Control Administrator
}

// The only roles CI may assign or remove: the ones main.bicep assigns.
var assignable = join(map(items(loadJsonContent('roles.json')), r => r.value), ', ')

// Standard "constrain roles and principal types" condition (ABAC, version 2.0).
var rbacCondition = '((!(ActionMatches{\'Microsoft.Authorization/roleAssignments/write\'})) OR (@Request[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {${assignable}} AND @Request[Microsoft.Authorization/roleAssignments:PrincipalType] ForAnyOfAnyValues:StringEqualsIgnoreCase {\'ServicePrincipal\'})) AND ((!(ActionMatches{\'Microsoft.Authorization/roleAssignments/delete\'})) OR (@Resource[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {${assignable}}))'

// ---------------------------------------------------------------- deploy identity (main branch)
// Name, federated credential and Contributor assignment are unchanged from
// when this lived in main.bicep, so applying this to an existing deployment
// keeps the same client ID.
resource github 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-${prefix}-github-${suffix}'
  location: location
  tags: tags
}

resource githubFederation 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2023-01-31' = {
  parent: github
  name: 'github-${githubBranch}'
  properties: {
    issuer: 'https://token.actions.githubusercontent.com'
    subject: 'repo:${githubRepo}:ref:refs/heads/${githubBranch}'
    audiences: ['api://AzureADTokenExchange']
  }
}

resource githubContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, github.id, builtIn.contributor)
  properties: {
    principalId: github.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', builtIn.contributor)
  }
}

resource githubRbacAdmin 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, github.id, builtIn.rbacAdmin)
  properties: {
    principalId: github.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', builtIn.rbacAdmin)
    description: 'Ride Heatmap CI: may assign only the data roles in infra/roles.json, to service principals.'
    conditionVersion: '2.0'
    condition: rbacCondition
  }
}

// ---------------------------------------------------------------- plan identity (pull requests)
resource plan 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-${prefix}-github-plan-${suffix}'
  location: location
  tags: tags
}

resource planFederation 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2023-01-31' = {
  parent: plan
  name: 'github-pull-request'
  properties: {
    issuer: 'https://token.actions.githubusercontent.com'
    subject: 'repo:${githubRepo}:pull_request'
    audiences: ['api://AzureADTokenExchange']
  }
}

// Reader plus what-if. Can't write, list keys or read app settings.
resource whatIfRole 'Microsoft.Authorization/roleDefinitions@2022-04-01' = {
  name: guid(resourceGroup().id, 'ride-heatmap-what-if')
  properties: {
    roleName: 'Ride Heatmap what-if (${resourceGroup().name})'
    description: 'Read the resource group and preview Bicep deployments (what-if) without changing anything.'
    type: 'CustomRole'
    assignableScopes: [resourceGroup().id]
    permissions: [
      {
        actions: [
          '*/read'
          'Microsoft.Resources/deployments/whatIf/action'
          'Microsoft.Resources/deployments/validate/action'
        ]
        notActions: []
      }
    ]
  }
}

resource planRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, plan.id, whatIfRole.id)
  properties: {
    principalId: plan.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: whatIfRole.id
  }
}

output deployClientId string = github.properties.clientId
output planClientId string = plan.properties.clientId
output tenantId string = subscription().tenantId
output subscriptionId string = subscription().subscriptionId
