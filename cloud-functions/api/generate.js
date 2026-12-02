import {createPublicHandler} from '../../lib/public-api.mjs';
import {requireWorkshop} from '../../lib/account-auth.mjs';
export const onRequest=requireWorkshop(createPublicHandler());
