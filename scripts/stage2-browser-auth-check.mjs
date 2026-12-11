#!/usr/bin/env node
/** Unsigned browser smoke check only; it never enters credentials or signs up. */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium as playwright } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const require=createRequire(import.meta.url);
const {inflate}=require(join(dirname(require.resolve('@sparticuz/chromium')),'lambdafs.cjs'));
const bin=join(process.cwd(),'node_modules/@sparticuz/chromium/bin');
await inflate(join(bin,'al2023.tar.br'));
process.env.LD_LIBRARY_PATH=`/tmp/al2023/lib${process.env.LD_LIBRARY_PATH?`:${process.env.LD_LIBRARY_PATH}`:''}`;
const executablePath=await chromium.executablePath();
const browser=await playwright.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];
page.on('pageerror',error=>errors.push(error.message));
try {
 const url=process.env.STAGE2_PREVIEW_URL??'http://127.0.0.1:3001/';
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.locator('.auth-page').waitFor({timeout:15000});
 const desktop=await page.locator('body').evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth}));
 await page.getByRole('button',{name:'Create your account'}).click();
 const signup=await page.getByRole('heading',{name:'Start with a clear space.'}).count()===1;
 const password=await page.locator('input[type=password]').count()===1;
 await page.getByRole('button',{name:'Back to sign in'}).click();
 await page.getByRole('button',{name:'Forgot password?'}).click();
 const reset=await page.getByRole('heading',{name:'Reset your password.'}).count()===1;
 await page.setViewportSize({width:390,height:844});
 const mobile=await page.locator('body').evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth}));
 const passed=desktop.scroll===desktop.client&&mobile.scroll===mobile.client&&signup&&password&&reset&&!errors.length;
 console.log(JSON.stringify({signedOutGate:true,signupForm:signup,passwordInput:password,passwordResetForm:reset,desktopWidth:desktop,mobileWidth:mobile,noPageErrors:errors.length===0,passed},null,2));
 if(!passed)process.exitCode=1;
} finally {await browser.close()}
