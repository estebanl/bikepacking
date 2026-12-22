import {generateFit} from './fit.mjs'
import {writeFileSync} from 'node:fs'
import {registry} from './registry.mjs'

writeFileSync('src/registry.generated.json',JSON.stringify(registry(),null,2)+'\n')
const path='src/fit.generated.json'
writeFileSync(path,JSON.stringify(await generateFit(path))+'\n')
