import {defineConfig} from '@playwright/test'
export default defineConfig({
  testMatch:'**/viewer.spec.ts',workers:1,timeout:90000,
  webServer:{command:'npx vite preview --base=/bikepacking/configurator/ --host 127.0.0.1 --port 4183 --strictPort',url:'http://127.0.0.1:4183/bikepacking/configurator/'},
  use:{baseURL:'http://127.0.0.1:4183/bikepacking/configurator/',launchOptions:{
    executablePath:process.env.CHROMIUM, args:['--enable-unsafe-swiftshader']
  }}
})
