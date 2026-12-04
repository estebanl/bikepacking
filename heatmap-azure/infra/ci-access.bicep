// Roles of the GitHub Actions identities on the app resource group.
// Deployed by ci-identity.bicep; see there.
//
//   deploy identity : Contributor, plus Role Based Access Control
//                     Administrator limited by a condition: it may assign or
//                     remove only the data roles in roles.json, and only for
//                     the apps' own managed identities (roleAssigneePrincipalIds).
//                     It can't grant any role to itself, the plan identity or
//                     any other principal, or grant any admin role.
//   plan identity   : a custom role with */read plus what-if and validate.
//                     It can't write, list keys or read app settings.

param deployPrincipalId string
param planPrincipalId string

@description('The only principals the deploy identity may assign roles to.')
param roleAssigneePrincipalIds array

var builtIn = {
  contributor: 'b24988ac-6180-42a0-ab88-20f7382dd24c'
  rbacAdmin: 'f58310d9-a9f6-439a-9e8d-f62e7b41a168' // Role Based Access Control Administrator
}

var roleIds = join(map(items(loadJsonContent('roles.json')), r => r.value), ', ')
var principalIds = join(roleAssigneePrincipalIds, ', ')
var allowed = 'RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {${roleIds}}'
var allowedPrincipal = 'PrincipalId] ForAnyOfAnyValues:GuidEquals {${principalIds}}'

// "Constrain roles and principals" condition (ABAC, version 2.0).
var rbacCondition = '((!(ActionMatches{\'Microsoft.Authorization/roleAssignments/write\'})) OR (@Request[Microsoft.Authorization/roleAssignments:${allowed} AND @Request[Microsoft.Authorization/roleAssignments:${allowedPrincipal})) AND ((!(ActionMatches{\'Microsoft.Authorization/roleAssignments/delete\'})) OR (@Resource[Microsoft.Authorization/roleAssignments:${allowed} AND @Resource[Microsoft.Authorization/roleAssignments:${allowedPrincipal}))'

resource deployContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, deployPrincipalId, builtIn.contributor)
  properties: {
    principalId: deployPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', builtIn.contributor)
  }
}

resource deployRbacAdmin 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, deployPrincipalId, builtIn.rbacAdmin)
  properties: {
    principalId: deployPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', builtIn.rbacAdmin)
    description: 'Ride Heatmap CI: only the data roles in infra/roles.json, only for the apps\' managed identities.'
    conditionVersion: '2.0'
    condition: rbacCondition
  }
}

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
  name: guid(resourceGroup().id, planPrincipalId, whatIfRole.id)
  properties: {
    principalId: planPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: whatIfRole.id
  }
}
