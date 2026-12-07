import {createRoot} from 'react-dom/client';
import CreativeStudio from '../app/studio/CreativeStudio';
import './preview-host.css';

createRoot(document.getElementById('root')!).render(
  <CreativeStudio owner="standalone-demo" />
);
