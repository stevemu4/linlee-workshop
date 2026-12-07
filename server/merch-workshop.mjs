import {requireWorkshop,adminIds} from '../lib/account-auth.mjs';
import {createMerchEndpoint} from './merch-feishu.mjs';

export const merchFeishuEndpoint=createMerchEndpoint({requireWorkshop,adminIds});
