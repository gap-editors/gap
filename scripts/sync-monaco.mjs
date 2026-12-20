// Copies Monaco's prebuilt distribution into public/monaco/vs so it is served
// locally (offline, CSP-friendly) without going through the Vite bundler.
//
// Worker assets ship with content hashes in their file names; they are renamed
// to stable names (editor.worker.js, ts.worker.js, ...) that monaco-setup.ts
// points MonacoEnvironment.getWorker at.
//
// Monaco 0.55's published `min/vs` build targets newer browsers than macOS
// 10.15's Safari/WebKit. Every JS file is therefore transpiled down to
// Safari 14 syntax with esbuild, the one non-transpilable RegExp lookbehind
// (used by Monaco's color provider, supported only from Safari 16.4) is
// rewritten, and worker bundles get small runtime polyfills prepended because
// they run in a separate JS realm that public/compat.js does not reach.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformWithEsbuild } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', 'monaco-editor', 'min', 'vs');
const target = path.join(root, 'public', 'monaco', 'vs');

if (!fs.existsSync(path.join(source, 'loader.js'))) {
  console.error('[sync-monaco] monaco-editor is not installed. Run `pnpm install` first.');
  process.exit(1);
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.cpSync(source, target, { recursive: true });

// Rename hashed worker bundles to stable names used by MonacoEnvironment.
const assetsDir = path.join(target, 'assets');
const renamed = [];
for (const fileName of fs.readdirSync(assetsDir)) {
  const match = /^([a-z]+)\.worker-[A-Za-z0-9_-]+\.js$/.exec(fileName);
  if (!match) continue;
  const stableName = `${match[1]}.worker.js`;
  fs.renameSync(path.join(assetsDir, fileName), path.join(assetsDir, stableName));
  renamed.push(stableName);
}

// Monaco's color providers build this regex with `new RegExp(...)`:
//   (?<=['"\s])(#)([A-Fa-f0-9]{3})\b|...
// Lookbehind assertions throw a SyntaxError on Safari < 16.4. Consuming the
// prefix in a non-capturing group keeps all capture-group indexes intact.
const LOOKBEHIND_COLOR = String.raw`(?<=['"\\s])`;
const CONSUMING_COLOR = String.raw`(?:['"\\s])`;

// Runs at the very start of every classic worker bundle (editor/css/html/json/ts).
const WORKER_COMPAT = String.raw`(function(){
'use strict';
function def(target,name,fn){try{Object.defineProperty(target,name,{value:fn,configurable:true,writable:true});}catch(e){try{target[name]=fn;}catch(e2){}}}
function toInt(v){var n=Number(v);if(isNaN(n)||n===0||!isFinite(n))return 0;return n<0?Math.ceil(n):Math.floor(n);}
if(typeof Object.hasOwn!=='function'){def(Object,'hasOwn',function(obj,key){if(obj===null||obj===undefined)throw new TypeError('Cannot convert undefined or null to object');return Object.prototype.hasOwnProperty.call(Object(obj),key);});}
if(typeof WeakRef!=='function'){var WR=function(target){if(!(this instanceof WR))throw new TypeError("Failed to construct 'WeakRef'");this._target=target;};WR.prototype.deref=function(){return this._target;};try{Object.defineProperty(globalThis,'WeakRef',{value:WR,configurable:true,writable:true});}catch(e){}}
if(typeof FinalizationRegistry!=='function'){var FR=function(cb){if(typeof cb!=='function')throw new TypeError('FinalizationRegistry requires a cleanup callback');this._cb=cb;};FR.prototype.register=function(){};FR.prototype.unregister=function(){};try{Object.defineProperty(globalThis,'FinalizationRegistry',{value:FR,configurable:true,writable:true});}catch(e){}}
if(typeof Array.prototype.at!=='function'){def(Array.prototype,'at',function(index){var n=toInt(index);if(n<0)n+=this.length;if(n<0||n>=this.length)return undefined;return this[n];});}
if(typeof String.prototype.at!=='function'){def(String.prototype,'at',function(index){var n=toInt(index);if(n<0)n+=this.length;if(n<0||n>=this.length)return undefined;return this.charAt(n);});}
if(typeof Array.prototype.findLast!=='function'){def(Array.prototype,'findLast',function(predicate,thisArg){for(var i=this.length-1;i>=0;i--){if(predicate.call(thisArg,this[i],i,this))return this[i];}return undefined;});}
if(typeof Array.prototype.findLastIndex!=='function'){def(Array.prototype,'findLastIndex',function(predicate,thisArg){for(var i=this.length-1;i>=0;i--){if(predicate.call(thisArg,this[i],i,this))return i;}return -1;});}
if(typeof structuredClone!=='function'){
var clone=function(value,seen){if(value===null||typeof value!=='object')return value;if(seen.has(value))return seen.get(value);if(value instanceof Date)return new Date(value.getTime());if(value instanceof RegExp)return new RegExp(value.source,value.flags||'');if(typeof ArrayBuffer!=='undefined'&&value instanceof ArrayBuffer)return value.slice(0);if(typeof ArrayBuffer!=='undefined'&&ArrayBuffer.isView&&ArrayBuffer.isView(value)){var buf=clone(value.buffer,seen);if(typeof DataView!=='undefined'&&value instanceof DataView)return new DataView(buf,value.byteOffset,value.byteLength);return new value.constructor(buf,value.byteOffset,value.length);}if(value instanceof Map){var m=new Map();seen.set(value,m);value.forEach(function(item,key){m.set(clone(key,seen),clone(item,seen));});return m;}if(value instanceof Set){var s=new Set();seen.set(value,s);value.forEach(function(item){s.add(clone(item,seen));});return s;}if(Array.isArray(value)){var a=[];seen.set(value,a);for(var i=0;i<value.length;i++){if(i in value)a[i]=clone(value[i],seen);}a.length=value.length;return a;}var o={};seen.set(value,o);var keys=Object.keys(value);for(var k=0;k<keys.length;k++){o[keys[k]]=clone(value[keys[k]],seen);}return o;};
def(globalThis,'structuredClone',function(value){return clone(value,new WeakMap());});
}
if(typeof Intl!=='undefined'&&typeof Intl.Segmenter!=='function'){
var Seg=function(locales,options){this._granularity=options&&options.granularity?String(options.granularity):'grapheme';};
Seg.prototype.resolvedOptions=function(){return{locale:'en',granularity:this._granularity};};
Seg.prototype.segment=function(input){var text=String(input),segments=[],i;if(this._granularity==='grapheme'){i=0;while(i<text.length){var code=text.charCodeAt(i),size=code>=55296&&code<=56319&&i+1<text.length?2:1;segments.push({segment:text.slice(i,i+size),index:i,input:text,isWordLike:false});i+=size;}}else if(this._granularity==='word'){var wordPattern=/[A-Za-z0-9_\u00c0-\uffff]+|\s+|[^\sA-Za-z0-9_\u00c0-\uffff]/g,m;while((m=wordPattern.exec(text))){segments.push({segment:m[0],index:m.index,input:text,isWordLike:/^[A-Za-z0-9_\u00c0-\uffff]/.test(m[0])});}}else{var start=0;for(i=0;i<text.length;i++){if(text.charAt(i)==='.'||text.charAt(i)==='!'||text.charAt(i)==='?'){segments.push({segment:text.slice(start,i+1),index:start,input:text,isWordLike:false});start=i+1;}}if(start<text.length)segments.push({segment:text.slice(start),index:start,input:text,isWordLike:false});}var result={containing:function(index){for(var k=0;k<segments.length;k++){var item=segments[k];if(index>=item.index&&index<item.index+item.segment.length)return item;}return undefined;}};if(typeof Symbol!=='undefined'&&Symbol.iterator){result[Symbol.iterator]=function(){var nextIndex=0,it={next:function(){if(nextIndex>=segments.length)return{value:undefined,done:true};return{value:segments[nextIndex++],done:false};}};if(Symbol.iterator)it[Symbol.iterator]=function(){return it;};return it;};}return result;};
Seg.supportedLocalesOf=function(locales){if(typeof locales==='string')return[locales];return Array.isArray(locales)?locales.slice():[];};
try{Intl.Segmenter=Seg;}catch(e){}
}
if(typeof crypto!=='undefined'&&typeof crypto.randomUUID!=='function'){var uuid=function(){var bytes=new Uint8Array(16);crypto.getRandomValues(bytes);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;var hex=[];for(var i=0;i<16;i++)hex.push((bytes[i]+256).toString(16).slice(1));var v=hex.join('');return v.slice(0,8)+'-'+v.slice(8,12)+'-'+v.slice(12,16)+'-'+v.slice(16,20)+'-'+v.slice(20);};try{Object.defineProperty(crypto,'randomUUID',{value:uuid,configurable:true,writable:true});}catch(e){}}
})();`;

const jsFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (full.endsWith('.js')) jsFiles.push(full);
  }
})(target);

let lookbehindFixes = 0;
let workerFiles = 0;
for (const file of jsFiles) {
  let code = fs.readFileSync(file, 'utf8');
  if (code.includes(LOOKBEHIND_COLOR)) {
    const parts = code.split(LOOKBEHIND_COLOR);
    lookbehindFixes += parts.length - 1;
    code = parts.join(CONSUMING_COLOR);
  }
  const result = await transformWithEsbuild(code, file, {
    target: ['es2020', 'safari14'],
    loader: 'js',
    minify: true,
    legalComments: 'inline',
  });
  let output = result.code;
  if (output.includes(LOOKBEHIND_COLOR)) {
    throw new Error(`[sync-monaco] RegExp lookbehind still present in ${path.relative(target, file)}`);
  }
  if (path.dirname(file) === assetsDir && path.basename(file).endsWith('.worker.js')) {
    output = `${WORKER_COMPAT}\n${output}`;
    workerFiles++;
  }
  fs.writeFileSync(file, output);
}

console.log(
  `[sync-monaco] Synced Monaco to public/monaco/vs (${renamed.sort().join(', ')}; ` +
    `${jsFiles.length} JS files transpiled for Safari 14, ${workerFiles} workers polyfilled, ` +
    `${lookbehindFixes} lookbehind regexes rewritten)`
);
