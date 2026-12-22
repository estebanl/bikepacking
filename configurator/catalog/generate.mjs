import {writeFileSync} from 'node:fs'
import {registry} from './registry.mjs'

writeFileSync('src/registry.generated.json',JSON.stringify(registry(),null,2)+'\n')
