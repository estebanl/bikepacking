import {defineConfig} from '@playwright/test'
const deployed=process.env.RIG_STUDIO_URL
export default defineConfig({
  testMatch:'**/viewer.spec.ts',workers:1,timeout:90000,
  webServer:deployed?undefined:{command:'npx vite preview --base=/bikepacking/configurator/ --host 127.0.0.1 --port 4183 --strictPort',url:'http://127.0.0.1:4183/bikepacking/configurator/'},
  use:{baseURL:deployed??'http://127.0.0.1:4183/bikepacking/configurator/',launchOptions:{
    executablePath:process.env.CHROMIUM, args:['--enable-unsafe-swiftshader']
  }}
})
