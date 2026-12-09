import { Tooltip } from 'antd';

// Hover on an order / stage («4 people», its bar) shows who works it (owner 09.12).
// One component for every place that shows a team size.
export default function PeopleTip({ names, children }) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return children;
  return (
    <Tooltip
      mouseEnterDelay={0.15}
      title={<div className="people-tip">{list.map((n) => <div key={n}>{n}</div>)}</div>}
    >
      {children}
    </Tooltip>
  );
}
