// GitHub Actions identities for the Ride Heatmap.
//
// The one part of the infrastructure CI can't deploy itself, because it
// grants CI its own permissions. An Owner applies it with ../bootstrap-ci.sh.
//
// Deployed to its own resource group (default rg-ride-heatmap-ci), where CI
// has no role at all: Contributor on the app resource group therefore can't
// add a federated credential to these identities or otherwise change them.
// Their roles on the app resource group are in ci-access.bicep.
//
//   deploy identity : federated to pushes on the main branch.
//   plan identity   : federated to pull requests from this repository,
//                     read-only plus what-if.

@description('GitHub repository allowed to sign in via OIDC, as owner/name.')
param githubRepo string

@description('Branch whose pushes may deploy.')
param githubBranch string = 'main'

@description('Resource group holding the app (main.bicep).')
param appResourceGroup string

@description('Managed identities main.bicep assigns roles to (its roleAssigneePrincipalIds output).')
param roleAssigneePrincipalIds array

param prefix string = 'heatmap'
param location string = resourceGroup().location

var suffix = take(uniqueString(resourceGroup().id), 6)
var tags = { app: 'ride-heatmap' }

resource deploy 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-${prefix}-github-deploy-${suffix}'
  location: location
  tags: tags
}

resource deployFederation 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2023-01-31' = {
  parent: deploy
  name: 'github-${githubBranch}'
  properties: {
    issuer: 'https://token.actions.githubusercontent.com'
    subject: 'repo:${githubRepo}:ref:refs/heads/${githubBranch}'
    audiences: ['api://AzureADTokenExchange']
  }
}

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

module access 'ci-access.bicep' = {
  name: 'heatmap-ci-access'
  scope: resourceGroup(appResourceGroup)
  params: {
    deployPrincipalId: deploy.properties.principalId
    planPrincipalId: plan.properties.principalId
    roleAssigneePrincipalIds: roleAssigneePrincipalIds
  }
}

output deployClientId string = deploy.properties.clientId
output planClientId string = plan.properties.clientId
output tenantId string = subscription().tenantId
output subscriptionId string = subscription().subscriptionId
