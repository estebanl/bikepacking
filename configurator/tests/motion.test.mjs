import test from 'node:test'
import assert from 'node:assert/strict'
import {motion} from '../src/motion.ts'

test('bounded motion interpolates normally and settles on sparse frames',()=>{
  const dropper=motion(350)
  dropper.to(150,1000)
  assert.equal(dropper.done,false)
  assert.equal(dropper.step(995),0)
  assert.equal(dropper.step(1200),70)
  assert.equal(dropper.done,false)
  assert.equal(dropper.step(1500),150)
  assert.equal(dropper.done,true)

  // A single sparse frame past the duration completes in one step.
  dropper.to(0,2000)
  assert.equal(dropper.step(2750),0)
  assert.equal(dropper.done,true)
})

test('rapid target updates between frames preserve elapsed travel and handle reversal',()=>{
  const dropper=motion(350)
  for(let step=1;step<=9;step++)dropper.to(step*5,1000+(step-1)*30)
  assert.equal(dropper.step(1250),43.5)
  assert.equal(dropper.done,false)

  // Reversing mid-flight starts from the interpolated position at the change time.
  dropper.to(0,1260)
  assert.equal(dropper.step(1300),31)
  assert.equal(dropper.step(1500),0)
  assert.equal(dropper.done,true)
})

test('reduced motion and snap finish immediately without intermediate frames',()=>{
  const rear=motion(1.9)
  rear.snap(1)
  assert.equal(rear.value,1)
  assert.equal(rear.done,true)
  assert.equal(rear.step(100),1)

  rear.to(0,500,true)
  assert.equal(rear.step(500,true),0)
  assert.equal(rear.done,true)
})
