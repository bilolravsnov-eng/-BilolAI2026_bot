const https = require('node:https');
const dns = require('node:dns/promises');
const ip = require('ipaddr.js');
const { chromium } = require('playwright');

async function readPage(link) {
  const url = new URL(link);
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/^[a-z0-9.-]+\.[a-z]+$/i.test(url.hostname)) throw Error('HTTPS');
  const [address] = await dns.resolve4(url.hostname);
  if (ip.parse(address).range() !== 'unicast') throw Error('public only');
  const html = await new Promise((resolve, reject) => {
    https.get(url, {
      family: 4, agent: false, signal: AbortSignal.timeout(12000),
      lookup: (_, options, done) => done(null, address, 4),
    }, res => {
      res.on('error', reject);
      if (res.statusCode !== 200 || !/^text\/html/i.test(res.headers['content-type'])) {
        res.destroy();
        return reject(Error('HTML'));
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', part => {
        body += part;
        if (body.length > 1500000) res.destroy(Error('size'));
      });
      res.on('end', () => resolve(body));
    }).on('error', reject);
  });
  return extract(html);
}

async function extract(html) {
  const browser = await chromium.launch({timeout: 12000});
  try {
    const page = await browser.newPage({javaScriptEnabled:false, offline:true, serviceWorkers:'block'});
    await page.route('**/*', route => route.abort());
    await page.setContent(html, {timeout: 8000, waitUntil:'domcontentloaded'});
    const text = (await page.locator('body').innerText({timeout:3000})).trim();
    if (!text) throw Error('empty');
    return text.slice(0, 6000);
  } finally {
    await browser.close();
  }
}
module.exports = {readPage, extract};
