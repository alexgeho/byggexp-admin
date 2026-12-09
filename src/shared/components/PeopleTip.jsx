import { Tooltip } from 'antd';

// Hover on an order / stage («4 people», its bar) shows who works it (owner 09.12).
// One component for every place that shows a team size.
// `head` (e.g. the stage budget) goes on top, a gap, then the names (owner 09.12).
export default function PeopleTip({ names, head, children }) {
  const list = (names || []).filter(Boolean);
  if (!list.length && !head) return children;
  return (
    <Tooltip
      mouseEnterDelay={0.15}
      title={(
        <div className="people-tip">
          {head ? <div className="people-tip__head">{head}</div> : null}
          {list.map((n) => <div key={n}>{n}</div>)}
        </div>
      )}
    >
      {children}
    </Tooltip>
  );
}
