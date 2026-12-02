import {requireWorkshop} from '../../../lib/account-auth.mjs';
import {createDocumentHandler} from '../../../lib/feishu-document.mjs';
export const onRequest=requireWorkshop(createDocumentHandler());
