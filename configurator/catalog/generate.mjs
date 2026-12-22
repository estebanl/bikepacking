import {release} from './release.mjs'
import {generateFit} from './fit.mjs'
import {writeFileSync} from 'node:fs'
import {registry} from './registry.mjs'

const records=registry('catalog/gear','public',true)
writeFileSync('src/registry.generated.json',JSON.stringify(records,null,2)+'\n')
const path='src/fit.generated.json'
const fit=await generateFit(path,records)
writeFileSync(path,JSON.stringify(fit)+'\n')
await release(records,fit)
