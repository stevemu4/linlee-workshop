import {finishAuth} from '../../../lib/feishu-auth.mjs';
import {requireWorkshop} from '../../../lib/account-auth.mjs';
export const onRequest=requireWorkshop(finishAuth);
