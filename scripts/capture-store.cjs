const {app,BrowserWindow}=require('electron')
const fs=require('fs'),path=require('path')
const {pathToFileURL}=require('url')
const root=path.resolve(__dirname,'..')
const dest=path.join(root,'output/store/gallery')
fs.mkdirSync(dest,{recursive:true})
const logFile=path.join(dest,'capture.log')
fs.writeFileSync(logFile,'')
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'bedo-listing-')))
app.commandLine.appendSwitch('force-device-scale-factor','2')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
app.whenReady().then(async()=>{
 const {frames}=await import(pathToFileURL(path.join(__dirname,'store-gallery/frames.mjs')).href)
 const win=new BrowserWindow({width:1200,height:675,useContentSize:true,show:false,frame:false,webPreferences:{offscreen:true,backgroundThrottling:false}})
 win.webContents.session.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_,done)=>done({cancel:true}))
 for(const lang of ['tr','en']){
  const dir=path.join(dest,lang)
  fs.mkdirSync(dir,{recursive:true})
  for(const [index,[name]] of frames.entries()){
   await win.loadFile(path.join(dest,'index.html'),{query:{lang,index:String(index)}})
   await wait(1250)
   const info=await win.webContents.executeJavaScript("document.querySelector('.ris-stage') && document.querySelector('.pitch h1').textContent")
   if(!info) throw new Error('Missing scene '+name)
   const img=await win.webContents.capturePage({x:0,y:0,width:1200,height:675})
   fs.writeFileSync(path.join(dir,name+'.png'),img.toPNG())
   fs.appendFileSync(logFile,JSON.stringify({lang,name,info,...img.getSize()})+'\n')
  }
 }
}).catch(e=>{fs.appendFileSync(logFile,String(e.stack || e));app.exit(1)}).finally(()=>app.quit())
