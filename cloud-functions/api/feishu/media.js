import {requireWorkshop} from '../../../lib/account-auth.mjs';
import {createMediaHandler} from '../../../lib/feishu-media.mjs';
export const onRequest=requireWorkshop(createMediaHandler());
