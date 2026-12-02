import React from 'react';
import {createRoot} from 'react-dom/client';
import Home from '../app/TeamGate';
import AccountGate from '../app/Account';
import '../app/globals.css';
import '../app/workshop.css';
import '../app/motion.css';
import {Toasts,ConfirmHost} from '../app/motion';
createRoot(document.getElementById('root')!).render(<><AccountGate>{user=><Home key={user.id} user={user}/>}</AccountGate><Toasts/><ConfirmHost/></>);
