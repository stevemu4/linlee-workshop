import React, { useEffect, useRef } from 'react';

type Props = {
  accountId: string;
  space: 'team' | 'device';
  projectId?: string;
  projectName?: string;
  launchDate?: string;
  grade?: string;
  theme: string;
};

export default function MerchPanel({ accountId, space, projectId, projectName, launchDate, grade, theme }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const query = new URLSearchParams({ workshop: '1', account: accountId, space });
  if (projectId) query.set('project', projectId);
  if (projectName) query.set('name', projectName);
  if (launchDate) query.set('date', launchDate);
  if (grade) query.set('grade', grade);
  useEffect(() => {
    const sync = () => frame.current?.contentWindow?.postMessage({ type: 'linleework-theme', theme }, location.origin);
    const ready = (event: MessageEvent) => {
      if (event.origin === location.origin && event.source === frame.current?.contentWindow && event.data?.type === 'linleework-merch-ready') sync();
    };
    sync();
    window.addEventListener('message', ready);
    return () => window.removeEventListener('message', ready);
  }, [theme, projectId, accountId]);
  return <iframe ref={frame} key={JSON.stringify([accountId, space, projectId])} title="周边大货测算" allow="clipboard-write"
    onLoad={event=>{event.currentTarget.dataset.loaded='true';}}
    src={'/merch/index.html?' + query.toString()} />;
}
