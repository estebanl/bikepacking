import {execFileSync} from 'node:child_process'
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read=path=>JSON.parse(readFileSync(path))
const blender=process.env.BLENDER || (process.platform==='darwin'?'/Applications/Blender.app/Contents/MacOS/Blender':'blender')
mkdirSync('work',{recursive:true})
copyFileSync('../../santacruz3d/build_blur.py','work/build_blur.py')
const profiles={}
for(const bike of Object.keys(read('../src/bikes.json'))){
  console.log(bike)
  execFileSync(blender,['-b','--factory-startup','--python-exit-code','1','-P','rig.py'],{
    stdio:'inherit',env:{...process.env,RIG_BIKE:bike,RIG_ARKEL_EXPORT:'1'}})
  profiles[bike]=read('work/profile.json')
}
const mounts=read('work/mounts.json')
const release='arkel-v1'
mkdirSync('../public/'+release,{recursive:true})
for(const id of Object.keys(mounts)){
  execFileSync('gltfpack',['-i','work/'+id+'.glb','-o','../public/'+release+'/'+id+'.glb','-cc','-kn','-km'])
}
writeFileSync('../src/arkel.json',JSON.stringify({release,mounts,profiles},null,2).replace(/\[\s+([-\d.,\s]+)\]/g,(_,values)=>'['+values.replace(/\s/g,'')+']')+'\n')
