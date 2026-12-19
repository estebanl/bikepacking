import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {randomUUID} from 'node:crypto'

const script=readFileSync(new URL('../delivery/Code.gs',import.meta.url),'utf8')
const draft={bike:'Solo',size:'XS',brand:'Example',product:'Bag',url:'https://example.org/bag',
  variant:'XL',category:'Bags',notes:'Private note',email:'',website:'',id:randomUUID()}

function mailbox(){
  const messages=[]
  const properties=new Map([['TURNSTILE_SECRET','fake'],['RECIPIENT','owner@example.org']])
  const mail={getRemainingDailyQuota:()=>100,sendEmail:(...args)=>messages.push(args)}
  const verify={success:true,action:'gear_request',hostname:'estebanl.github.io'}
  const fetcher={fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(verify)})}
  const post=runInNewContext(script+'\ndoPost',{
    ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({setMimeType:()=>JSON.parse(text)})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>properties.get(key),setProperty:(key,value)=>properties.set(key,value)
    })},
    MailApp:mail,UrlFetchApp:fetcher
  })
  function submit(changes={}){
    const contents=JSON.stringify({...draft,token:'test-token',...changes})
    return post({postData:{contents,length:contents.length}})
  }
  return {submit,messages,properties,mail,verify,fetcher}
}

test('private gear email with and without reply address, including retries',()=>{
  const {submit,messages,properties}=mailbox()
  assert.equal(submit().accepted,true)
  assert.equal(submit().accepted,true)
  assert.equal(submit({id:randomUUID(),email:'rider@example.org',to:'other@example.org'}).accepted,true)
  assert.equal(messages.length,2)
  for(const [to,,body] of messages){
    assert.equal(to,'owner@example.org')
    for(const value of Object.values(draft).filter(v=>v&&v!==draft.id))assert.ok(body.includes(value))
  }
  assert.equal(messages[0][3].replyTo,undefined)
  assert.equal(messages[1][3].replyTo,'rider@example.org')
  assert.doesNotMatch(properties.get('RECENT'),/rider|Private|example/)
})

test('reject spam, invalid input and exhausted quota without sending',()=>{
  const {submit,messages,mail}=mailbox()
  for(const invalid of [{website:'spam'},{email:'a@example.org,b@example.org'},
    {category:'Unknown'},{brand:'test\nheader'},{url:'https://name@example.org'},
    {email:'foo@invalid'},{product:' '},{url:'file:///gear'},{notes:'x'.repeat(2001)}]){
    assert.equal(submit(invalid).error,'invalid')
  }
  mail.getRemainingDailyQuota=()=>0
  assert.equal(submit().error,'limited')
  assert.equal(messages.length,0)
})

test('mail errors allow retry and bursts are limited',()=>{
  const {submit,messages,mail}=mailbox()
  const send=mail.sendEmail
  mail.sendEmail=()=>{throw new Error('mail failure')}
  assert.equal(submit().error,'unavailable')
  mail.sendEmail=send
  assert.equal(submit().accepted,true)
  for(let i=1;i<5;i++)assert.equal(submit({id:randomUUID()}).accepted,true)
  assert.equal(submit({id:randomUUID()}).error,'limited')
  assert.equal(messages.length,5)
})

test('require successful verification for this production host and action',()=>{
  const {submit,messages,properties,verify,fetcher}=mailbox()
  for(const token of ['',null,'x'.repeat(2049)])assert.equal(submit({token}).error,'verification')
  for(const hostname of ['localhost','127.0.0.1','example.com']){
    verify.hostname=hostname
    assert.equal(submit().error,'verification')
  }
  verify.hostname='estebanl.github.io'
  verify.action='other'
  assert.equal(submit().error,'verification')
  verify.action='gear_request'
  verify.success=false
  assert.equal(submit().error,'verification')
  verify.success=true
  properties.delete('TURNSTILE_SECRET')
  assert.equal(submit().error,'verification')
  properties.set('TURNSTILE_SECRET','fake')
  fetcher.fetch=()=>{throw Error()}
  assert.equal(submit().error,'unavailable')
  assert.equal(messages.length,0)
})

test('send only token and secret to Siteverify and reject reused tokens',()=>{
  const {submit,messages,fetcher}=mailbox()
  const seen=new Set()
  fetcher.fetch=(url,options)=>{
    assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify')
    assert.deepEqual(Object.keys(options.payload).sort(),['response','secret'])
    assert.equal(options.payload.secret,'fake')
    const token=options.payload.response
    const success=!seen.has(token)
    seen.add(token)
    return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({
      success,action:'gear_request',hostname:'estebanl.github.io'
    })}
  }
  assert.equal(submit().accepted,true)
  assert.equal(submit().error,'verification')
  assert.equal(submit({token:'fresh'}).accepted,true)
  assert.equal(messages.length,1)
})
