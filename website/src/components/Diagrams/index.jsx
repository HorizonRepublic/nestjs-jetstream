import React from 'react';
import DecisionChain from './DecisionChain';
import Fanout from './Fanout';
import Figure from './Figure';
import Lanes from './Lanes';
import Pipeline from './Pipeline';
import SequenceFlow from './SequenceFlow';
import { Pill, arrowMarker, cx } from './draw';

export { default as RetryTimeline } from './RetryTimeline';

export const BroadcastFanout = ({ children }) => (
  <Fanout
    id="broadcast-fanout"
    title="One broadcast, a copy for every service's consumer"
    origin={{ title: 'Publisher', sub: 'client.emit()' }}
    source={{ title: 'broadcast-stream', lines: ['shared by every service', 'Limits retention · stored once'] }}
    targets={[
      { title: 'orders', sub: 'own consumer', chip: 'nak → retry', state: 'redeliver' },
      { title: 'payments', sub: 'own consumer', chip: 'ack', state: 'ack' },
      { title: 'analytics', sub: 'own consumer', chip: 'ack', state: 'ack' },
    ]}
    caption="Each consumer settles its own copy: a nak in orders redelivers only to orders."
  >
    {children}
  </Fanout>
);

export const BroadcastRetries = ({ children }) => (
  <Lanes
    id="broadcast-retries"
    title="Each consumer retries its own copy of a broadcast"
    lanes={[
      { title: 'orders', sub: 'orders-consumer', attempts: [{ state: 'redeliver', label: 'nak' }, { state: 'ack', label: 'ack' }], waits: ['+2 s'] },
      { title: 'payments', sub: 'payments-consumer', attempts: [{ state: 'ack', label: 'ack' }], waits: [] },
      { title: 'analytics', sub: 'analytics-consumer', attempts: [{ state: 'ack', label: 'ack' }], waits: [] },
    ]}
    caption="Delivery counts are per consumer: orders can dead-letter a message payments processed fine."
  >
    {children}
  </Lanes>
);

export const OrderedFanout = ({ children }) => (
  <Fanout
    id="ordered-fanout"
    title="Every instance reads the whole ordered stream"
    origin={{ title: 'Publisher', sub: 'client.emit()' }}
    source={{ title: '{svc}…_ordered-stream', lines: ['one per service', 'Limits retention'] }}
    targets={[
      { title: 'Instance A', sub: 'own ordered consumer' },
      { title: 'Instance B', sub: 'own ordered consumer' },
      { title: 'Instance C', sub: 'own ordered consumer' },
    ]}
    caption="Each instance gets every message, in order, through its own ephemeral consumer."
  >
    {children}
  </Fanout>
);

export const RpcCore = ({ children }) => (
  <SequenceFlow
    id="rpc-core"
    title="Core RPC: request and reply over plain NATS"
    actors={[
      { id: 'client', title: 'Client' },
      { id: 'nats', title: 'NATS' },
      { id: 'server', title: 'Server', sub: 'queue group' },
    ]}
    items={[
      { from: 'client', to: 'nats', label: 'nc.request(subject, payload)' },
      { from: 'nats', to: 'server', label: 'deliver to one subscriber' },
      { from: 'server', to: 'server', label: 'handler(data)' },
      { from: 'server', to: 'nats', label: 'msg.respond(result)', state: 'ack' },
      { from: 'nats', to: 'client', label: 'reply', state: 'ack' },
    ]}
  >
    {children}
  </SequenceFlow>
);

export const RpcJetStream = ({ children }) => (
  <SequenceFlow
    id="rpc-jetstream"
    title="JetStream RPC: a stored command and a direct reply"
    actors={[
      { id: 'client', title: 'Client' },
      { id: 'js', title: 'JetStream' },
      { id: 'server', title: 'Server', sub: 'consumer' },
    ]}
    items={[
      { from: 'client', to: 'js', label: 'js.publish(subject)\nx-reply-to · x-correlation-id' },
      { from: 'js', to: 'server', label: 'deliver' },
      { from: 'server', to: 'server', label: 'handler(data)' },
      { from: 'server', to: 'js', label: 'msg.ack()', state: 'ack' },
      { from: 'server', to: 'client', label: 'nc.publish(inbox, response)', state: 'ack', dashed: true },
    ]}
  >
    {children}
  </SequenceFlow>
);

export const DeadLetterFlow = ({ children }) => (
  <SequenceFlow
    id="dead-letter-flow"
    title="What happens when a message exhausts its attempts"
    actors={[
      { id: 'p', title: 'Publisher' },
      { id: 's', title: 'Source', sub: 'stream' },
      { id: 'c', title: 'Consumer' },
      { id: 'h', title: 'Handler' },
      { id: 'dlq', title: 'DLQ', sub: 'stream' },
      { id: 'cb', title: 'onDeadLetter' },
    ]}
    items={[
      { from: 'p', to: 's', label: 'emit()' },
      { from: 's', to: 'c', label: 'deliver, attempt 1…max_deliver' },
      { from: 'c', to: 'h', label: 'invoke handler' },
      { from: 'h', to: 'c', label: 'fails every attempt', state: 'redeliver', dashed: true },
      { note: 'delivery count == max_deliver', over: ['c'], state: 'redeliver' },
      { from: 'c', to: 'c', label: 'DeadLetter hook', state: 'trace' },
      { group: 'if', label: 'dlq configured', state: 'deliver' },
      { from: 'c', to: 'dlq', label: 'republish with tracking headers', state: 'dlq' },
      { from: 'dlq', to: 'c', label: 'ack', state: 'ack', dashed: true },
      { group: 'and', label: 'onDeadLetter set', state: 'trace' },
      { from: 'c', to: 'cb', label: 'onDeadLetter(info), notification', state: 'trace' },
      { note: 'errors are logged, the message still terminates', over: ['cb'], state: 'trace' },
      { end: true },
      { from: 'c', to: 's', label: 'term() the original', state: 'dlq', dashed: true },
      { else: 'without a DLQ' },
      { from: 'c', to: 'cb', label: 'onDeadLetter(info), primary', state: 'trace' },
      { from: 'cb', to: 'c', label: 'resolved', state: 'ack', dashed: true },
      { from: 'c', to: 's', label: 'term() the original', state: 'dlq', dashed: true },
      { end: true },
    ]}
  >
    {children}
  </SequenceFlow>
);

export const ScheduledDelivery = ({ children }) => (
  <Pipeline
    id="scheduled-delivery"
    title="A scheduled message waits as a holder, then fires on its subject"
    steps={[
      { title: 'client.emit()', mono: true, sub: ['with scheduleAt(date)'] },
      { title: 'Holder message', sub: ['_sch.order.reminder.*', 'in the event stream'], state: 'redeliver' },
      { title: 'NATS publishes', sub: ['ev.order.reminder', 'at the scheduled time'], state: 'deliver' },
      { title: '@EventPattern', mono: true, sub: ['handler runs'], state: 'ack' },
    ]}
    links={[{}, { label: 'waits', state: 'redeliver', wait: true }, {}]}
    caption="The server keeps the holder until its time comes, then publishes the event the handler consumes."
  >
    {children}
  </Pipeline>
);

export const SettlementDecisions = ({ children }) => (
  <DecisionChain
    id="settlement-decisions"
    title="How a handler's outcome settles the message"
    chains={[
      {
        start: 'Handler returns',
        decisions: [
          { question: 'ctx.shouldTerminate?', yes: { label: 'msg.term()', state: 'dlq' } },
          { question: 'retry on last attempt?', yes: { label: 'DLQ → term', state: 'dlq' } },
          { question: 'ctx.shouldRetry?', yes: { label: 'msg.nak()', state: 'redeliver' } },
        ],
        otherwise: { label: 'msg.ack()', state: 'ack' },
      },
      {
        start: 'Handler throws',
        decisions: [{ question: 'last attempt?', yes: { label: 'DLQ → term', state: 'dlq' } }],
        otherwise: { label: 'msg.nak()', state: 'redeliver' },
      },
    ]}
    caption="A returning handler is acked unless it asked otherwise; a throwing one is retried until its last attempt."
  >
    {children}
  </DecisionChain>
);

const SHUTDOWN_STEPS = [
  { title: 'SIGTERM', sub: 'onApplicationShutdown' },
  { title: 'ShutdownStart', sub: 'lifecycle hook' },
  { title: 'Stop consumers', sub: 'queued messages nak' },
];

export const ShutdownTimeline = ({ children }) => {
  const W = 760;
  const H = 236;
  const cardW = 200;
  const gap = (W - cardW * 3) / 2;
  const barY = 128;
  const waitW = 380;
  const barEnd = 560;
  const arrow = 'shutdown-arrow';

  return (
    <Figure id="shutdown-timeline" title="Graceful shutdown and its timeout budget" width={W} height={H} svg={
      <>
        <defs>{arrowMarker(arrow, 'var(--jt-fg-3)')}</defs>

        {SHUTDOWN_STEPS.map((step, i) => {
          const x = i * (cardW + gap);

          return (
            <g key={step.title}>
              {i > 0 && <line x1={x - gap} y1={34} x2={x - 3} y2={34} className={cx('edge')} markerEnd={`url(#${arrow})`} />}
              <rect x={x} y={8} width={cardW} height={52} rx={12} className={cx('card')} />
              <text x={x + 14} y={30} className={cx('title')}>{step.title}</text>
              <text x={x + 14} y={48} className={cx('sub', 'mono')} style={{ fontSize: 11 }}>{step.sub}</text>
            </g>
          );
        })}

        <path d={`M${2 * (cardW + gap) + cardW / 2} 60 V${barY - 34}`} className={cx('edge')} markerEnd={`url(#${arrow})`} />

        <text x={0} y={barY - 22} className={cx('tick')}>shutdownTimeout</text>
        <text x={waitW + 4} y={barY - 22} className={cx('tick')}>reserve ≥ min(½ budget, 2 s)</text>
        <g className={cx('deliver')}>
          <rect x={0} y={barY - 14} width={waitW} height={28} rx={8} className={cx('stateFill')} />
          <text x={14} y={barY + 4} className={cx('stateText')}>wait for in-flight handlers to settle</text>
        </g>
        <g className={cx('redeliver')}>
          <rect x={waitW + 4} y={barY - 14} width={barEnd - waitW - 4} height={28} rx={8} className={cx('stateFill')} />
          <text x={waitW + 16} y={barY + 4} className={cx('stateText')}>drain the connection</text>
        </g>
        <line x1={barEnd + 4} y1={barY} x2={barEnd + 30} y2={barY} className={cx('edge')} markerEnd={`url(#${arrow})`} />
        <Pill x={barEnd + 34} y={barY} text="ShutdownComplete" state="ack" anchor="start" mono={false} />

        <g className={cx('dlq')}>
          <line x1={barEnd} y1={barY + 20} x2={barEnd} y2={barY + 44} className={cx('stateLine')} />
          <text x={barEnd} y={barY + 62} textAnchor="middle" className={cx('stateText', 'mono')}>budget spent: close</text>
        </g>

        <text x={0} y={H - 6} className={cx('caption')}>
          Handlers get the budget minus the reserve; the drain gets the rest and is cut short when it runs out.
        </text>
      </>
    }>
      {children}
    </Figure>
  );
};
