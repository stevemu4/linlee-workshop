import {requireWorkshop} from '../../../lib/account-auth.mjs';
import {createCopydeskHandler} from '../../../lib/copydesk-ai.mjs';
export const onRequest=requireWorkshop(createCopydeskHandler());
