import { HomebridgePluginUiServer } from '@homebridge/plugin-ui-utils';
import { requestCode, verifyCode } from '../dist/koboldAuth.js';

const server = new HomebridgePluginUiServer();
server.onRequest('/request-code', requestCode);
server.onRequest('/verify-code', verifyCode);
server.ready();
