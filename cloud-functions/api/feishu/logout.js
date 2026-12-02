import {disconnect} from '../../../lib/feishu-auth.mjs';
import {requireWorkshop} from '../../../lib/account-auth.mjs';
export const onRequest=requireWorkshop(disconnect);
