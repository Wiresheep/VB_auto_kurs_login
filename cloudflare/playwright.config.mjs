import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'test/ui',workers:1,fullyParallel:false,
  use:{baseURL:'http://localhost:3000',viewport:{width:390,height:844},locale:'de-DE',
    launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}},
  webServer:{command:'node test/server.mjs',url:'http://localhost:3000',reuseExistingServer:false},
  projects:[{name:'light',use:{colorScheme:'light'}},{name:'dark',use:{colorScheme:'dark'}}]
});
