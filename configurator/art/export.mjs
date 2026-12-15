import {execFileSync} from 'node:child_process'
import {copyFileSync,mkdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
mkdirSync('work',{recursive:true})
copyFileSync('../../santacruz3d/build_blur.py','work/build_blur.py')
const blender=process.env.BLENDER || (process.platform==='darwin'?'/Applications/Blender.app/Contents/MacOS/Blender':'blender')
const bikes=JSON.parse(readFileSync('../src/bikes.json'))
for(const bike of process.argv.length>2?process.argv.slice(2):Object.keys(bikes)){
  if(!Object.hasOwn(bikes,bike))throw Error('Unknown bike')
  const out=bike==='blur-m'?'../public':'../public/'+bike
  mkdirSync(out,{recursive:true})
  execFileSync(blender,['-b','--factory-startup','--python-exit-code','1','-P','rig.py'],{stdio:'inherit',env:{...process.env,RIG_BIKE:bike}})
  for(const id of ['blur','pack','gear']){
    const name=id==='blur'&&bike!=='blur-m'?'bike':id
    execFileSync('gltfpack',['-i','work/'+id+'.glb','-o',out+'/'+name+'.glb','-cc','-kn','-km','-v'],{stdio:'inherit'})
  }
}
