import {execFileSync} from 'node:child_process'
import {copyFileSync, mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
mkdirSync('work',{recursive:true})
copyFileSync('../../santacruz3d/build_blur.py','work/build_blur.py')
const blender=process.env.BLENDER || (process.platform==='darwin'?'/Applications/Blender.app/Contents/MacOS/Blender':'blender')
execFileSync(blender,['-b','--factory-startup','--python-exit-code','1','-P','rig.py'],{stdio:'inherit'})
for (const id of ['blur','pack','gear']){
  execFileSync('gltfpack',['-i','work/'+id+'.glb','-o','../public/'+id+'.glb','-cc','-kn','-km','-v'],{stdio:'inherit'})
}
