// Isolated loopback demo. Uses only the built site and a synthetic session.
import http from 'node:http';
import {createWorkshopHandler} from '../server/server.mjs';

const port = Number(process.env.PREVIEW_PORT || 18791);
const host = '127.0.0.1';
const user = {id:'preview', name:'本地演示'};
const apiRoutes = new Map([
  ['/api/auth/session', () => Response.json({user, expiresAt:Date.now() + 8 * 3600000})],
  ['/api/feishu/session', () => Response.json({connected:false})],
]);
const handle = createWorkshopHandler({
  env:{PUBLIC_SITE_URL:'https://localhost'},
  apiRoutes,
  verifySession:async () => ({user}),
});
const server = http.createServer((request, response) => {
  if (request.headers.host !== host + ':' + port || !['GET','HEAD'].includes(request.method)) {
    response.writeHead(403);
    response.end();
    return;
  }
  return handle(request,response);
});
server.listen(port,host,() => console.log('工作坊本地预览 http://' + host + ':' + port + '/#campaign'));
