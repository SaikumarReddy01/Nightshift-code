// The store: its services, who calls whom, and the ways it can break.
export type NodeId =
  | 'gateway' | 'search' | 'catalog' | 'cart' | 'checkout' | 'payments' | 'inventory'
  | 'notify' | 'products-db' | 'cache' | 'orders-db' | 'queue' | 'card-network'

export interface ServiceNode { id: NodeId; label: string; what: string; external?: boolean }

export const NODES: ServiceNode[] = [
  { id: 'gateway', label: 'Gateway', what: 'Front door for every request' },
  { id: 'search', label: 'Search', what: 'Finds products' },
  { id: 'catalog', label: 'Catalog', what: 'Product pages' },
  { id: 'cart', label: 'Cart', what: 'Holds the basket' },
  { id: 'checkout', label: 'Checkout', what: 'Places orders' },
  { id: 'payments', label: 'Payments', what: 'Charges cards' },
  { id: 'inventory', label: 'Inventory', what: 'Reserves stock' },
  { id: 'notify', label: 'Emails', what: 'Sends order emails from the queue' },
  { id: 'products-db', label: 'Products DB', what: 'Product data' },
  { id: 'cache', label: 'Cache', what: 'Fast copies of hot data' },
  { id: 'orders-db', label: 'Orders DB', what: 'Orders and stock levels' },
  { id: 'queue', label: 'Queue', what: 'Work waiting to be done' },
  { id: 'card-network', label: 'Card network', what: 'Outside company, no access to its insides', external: true },
]
export const NODE_IDS = NODES.map((n) => n.id)
export const nodeOf = (id: NodeId) => NODES.find((n) => n.id === id)!

/** caller -> the things it depends on. Trouble travels the other way, from callee up to caller. */
export const CALLS: Record<NodeId, NodeId[]> = {
  gateway: ['search', 'catalog', 'cart', 'checkout'],
  search: ['products-db'],
  catalog: ['products-db', 'cache'],
  cart: ['cache'],
  checkout: ['payments', 'inventory', 'orders-db', 'queue'],
  payments: ['card-network'],
  inventory: ['orders-db'],
  notify: ['queue'],
  'products-db': [], cache: [], 'orders-db': [], queue: [], 'card-network': [],
}
/** Every node listed after everything it depends on. */
export const BOTTOM_UP: NodeId[] = [
  'products-db', 'cache', 'orders-db', 'queue', 'card-network',
  'payments', 'inventory', 'notify', 'search', 'catalog', 'cart', 'checkout', 'gateway',
]

export type Relation = 'self' | 'caller' | 'far-caller' | 'callee' | 'other'
export const RELATIONS: Relation[] = ['self', 'caller', 'far-caller', 'callee', 'other']

function reaches(from: NodeId, to: NodeId): boolean {
  return CALLS[from].some((c) => c === to || reaches(c, to))
}
/** Where `n` sits relative to a suspected root cause at `root`. */
export function relation(n: NodeId, root: NodeId): Relation {
  if (n === root) return 'self'
  if (CALLS[n].includes(root)) return 'caller'
  if (reaches(n, root)) return 'far-caller'
  if (reaches(root, n)) return 'callee'
  return 'other'
}

export type LogClass =
  | 'release_error' | 'out_of_memory' | 'cpu_starved' | 'pool_exhausted' | 'slow_query' | 'disk_full'
  | 'cache_eviction' | 'queue_backlog' | 'cert_expired' | 'rate_limited' | 'overload' | 'bad_config'
  | 'upstream_timeout' | 'routine'
export const LOG_CLASSES: LogClass[] = [
  'release_error', 'out_of_memory', 'cpu_starved', 'pool_exhausted', 'slow_query', 'disk_full',
  'cache_eviction', 'queue_backlog', 'cert_expired', 'rate_limited', 'overload', 'bad_config',
  'upstream_timeout', 'routine',
]
export const LOG_CLASS_LABEL: Record<LogClass, string> = {
  release_error: 'Broken code', out_of_memory: 'Out of memory', cpu_starved: 'Starved of CPU',
  pool_exhausted: 'No free connections', slow_query: 'Slow database query', disk_full: 'Disk full',
  cache_eviction: 'Cache throwing data away', queue_backlog: 'Queue falling behind',
  cert_expired: 'Expired certificate', rate_limited: 'Rate limited', overload: 'Too much traffic',
  bad_config: 'Wrong setting', upstream_timeout: 'Waiting on another service', routine: 'Nothing unusual',
}

export type FaultId =
  | 'bad_release' | 'memory_leak' | 'cpu_hot' | 'pool_exhausted' | 'slow_query' | 'disk_full'
  | 'cache_evicting' | 'stuck_consumer' | 'expired_cert' | 'rate_limited' | 'traffic_spike' | 'bad_config'
export type UnseenId = 'dns_failure' | 'deadlock'

export interface Fault {
  label: string
  /** Finishes the sentence "The root cause is ..." */
  cause: string
  fix: string
  nodes: NodeId[]
  log: LogClass
  /** Chance that each symptom shows on the broken service itself. */
  latency: number; errors: number
  cpu?: number; memory?: number; connections?: number; disk?: number
  change?: 'deploy' | 'config'
}
const APPS: NodeId[] = ['search', 'catalog', 'cart', 'checkout', 'payments', 'inventory', 'notify']

export const FAULTS: Record<FaultId, Fault> = {
  bad_release: { label: 'Ship a broken release', cause: 'a broken release', fix: 'Roll back to the previous version.', nodes: APPS, log: 'release_error', latency: 0.2, errors: 0.95, change: 'deploy' },
  bad_config: { label: 'Push a wrong setting', cause: 'a wrong setting', fix: 'Revert the last settings change.', nodes: APPS, log: 'bad_config', latency: 0.35, errors: 0.8, change: 'config' },
  memory_leak: { label: 'Leak memory', cause: 'a memory leak', fix: 'Restart it now, then capture a heap dump before it fills up again.', nodes: APPS, log: 'out_of_memory', latency: 0.85, errors: 0.55, memory: 0.95, cpu: 0.3 },
  cpu_hot: { label: 'Pin the CPU', cause: 'a CPU that is flat out', fix: 'Add instances, then profile the hot code path.', nodes: APPS, log: 'cpu_starved', latency: 0.95, errors: 0.25, cpu: 0.95 },
  pool_exhausted: { label: 'Use up its connections', cause: 'a used-up connection pool', fix: 'Raise the pool limit and find the code that is not giving connections back.', nodes: ['search', 'catalog', 'checkout', 'inventory'], log: 'pool_exhausted', latency: 0.9, errors: 0.6, connections: 0.95 },
  slow_query: { label: 'Slow its queries down', cause: 'a slow query', fix: 'Stop the query and add the missing index.', nodes: ['products-db', 'orders-db'], log: 'slow_query', latency: 0.95, errors: 0.15, cpu: 0.75, connections: 0.4 },
  disk_full: { label: 'Fill the disk', cause: 'a full disk', fix: 'Free space by clearing old files, then grow the volume.', nodes: ['products-db', 'orders-db', 'queue'], log: 'disk_full', latency: 0.4, errors: 0.9, disk: 0.96 },
  cache_evicting: { label: 'Overfill it', cause: 'a cache too full to be useful', fix: 'Give it more memory and shorten how long items are kept.', nodes: ['cache'], log: 'cache_eviction', latency: 0.85, errors: 0.2, memory: 0.9 },
  stuck_consumer: { label: 'Stop it reading the queue', cause: 'a stuck queue reader', fix: 'Skip the message it is stuck on and restart the reader.', nodes: ['notify'], log: 'queue_backlog', latency: 0.95, errors: 0.2 },
  expired_cert: { label: 'Let its certificate expire', cause: 'an expired certificate', fix: 'Renew the certificate and turn on automatic renewal.', nodes: ['payments', 'inventory', 'card-network'], log: 'cert_expired', latency: 0.1, errors: 0.97 },
  rate_limited: { label: 'Rate limit us', cause: 'an outside company limiting our requests', fix: 'Slow down and retry with backoff, then ask for a higher limit.', nodes: ['card-network'], log: 'rate_limited', latency: 0.3, errors: 0.85 },
  traffic_spike: { label: 'Send a flood of shoppers', cause: 'a flood of traffic', fix: 'Add instances and limit requests per visitor.', nodes: ['gateway'], log: 'overload', latency: 0.95, errors: 0.5, cpu: 0.7 },
}
export const FAULT_IDS = Object.keys(FAULTS) as FaultId[]

/** Two faults the agent is never trained on. They exist to test whether it admits it does not know. */
export const UNSEEN: Record<UnseenId, Fault> = {
  dns_failure: { label: 'Break its name lookups', cause: 'broken DNS lookups', fix: 'Fix the DNS resolver.', nodes: APPS, log: 'upstream_timeout', latency: 0.6, errors: 0.95 },
  deadlock: { label: 'Deadlock its threads', cause: 'deadlocked threads', fix: 'Restart it and fix the lock order.', nodes: APPS, log: 'cpu_starved', latency: 0.95, errors: 0.6 },
}
export const UNSEEN_IDS = Object.keys(UNSEEN) as UnseenId[]
export type AnyFault = FaultId | UnseenId
export const faultOf = (id: AnyFault): Fault => (id in FAULTS ? FAULTS[id as FaultId] : UNSEEN[id as UnseenId])
