import {requireWorkshop} from '../../../lib/account-auth.mjs';
import {createCalculatorHandler} from '../../../lib/calculator-ai.mjs';
export const onRequest=requireWorkshop(createCalculatorHandler());
