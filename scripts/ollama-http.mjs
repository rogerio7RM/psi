import http from 'node:http';
import { Readable } from 'node:stream';

// CPU inference can take several minutes before the first response header.
// Native HTTP leaves the timeout under the caller's AbortController instead
// of imposing fetch/undici's separate headers timeout.
export async function localOllamaFetch(url, options) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(url), { method:'POST', headers:options.headers, signal:options.signal }, res => resolve({
      ok:res.statusCode>=200 && res.statusCode<300, status:res.statusCode, body:Readable.toWeb(res),
      text:async()=>{ let result=''; for await(const chunk of res) result+=chunk.toString(); return result; }
    }));
    req.on('error',reject);
    req.end(options.body);
  });
}
