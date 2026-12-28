import type { NodeId } from '../core/world.ts'
type P = [number, number]
export interface Layout { box: string; w: number; h: number; font: number; at: Record<NodeId, P>; tracks: { from: NodeId; to: NodeId; d: P[] }[] }

export const WIDE: Layout = {
  box: '0 -8 940 470', w: 136, h: 40, font: 16,
  at: {
    gateway: [72, 200], search: [290, 40], catalog: [290, 120], cart: [290, 200], checkout: [290, 330],
    'products-db': [866, 40], cache: [866, 160], payments: [580, 250], inventory: [580, 330], queue: [580, 420],
    'card-network': [866, 250], 'orders-db': [866, 330], notify: [866, 420],
  },
  tracks: [
    { from: 'gateway', to: 'search', d: [[72, 200], [162, 200], [182, 180], [182, 60], [202, 40], [290, 40]] },
    { from: 'gateway', to: 'catalog', d: [[72, 200], [162, 200], [182, 180], [182, 140], [202, 120], [290, 120]] },
    { from: 'gateway', to: 'cart', d: [[72, 200], [290, 200]] },
    { from: 'gateway', to: 'checkout', d: [[72, 200], [162, 200], [182, 220], [182, 310], [202, 330], [290, 330]] },
    { from: 'search', to: 'products-db', d: [[290, 40], [866, 40]] },
    { from: 'catalog', to: 'products-db', d: [[290, 120], [660, 120], [740, 40], [866, 40]] },
    { from: 'catalog', to: 'cache', d: [[290, 120], [700, 120], [740, 160], [866, 160]] },
    { from: 'cart', to: 'cache', d: [[290, 200], [700, 200], [740, 160], [866, 160]] },
    { from: 'checkout', to: 'payments', d: [[290, 330], [392, 330], [412, 310], [412, 270], [432, 250], [580, 250]] },
    { from: 'checkout', to: 'inventory', d: [[290, 330], [580, 330]] },
    { from: 'checkout', to: 'orders-db', d: [[290, 330], [392, 330], [437, 375], [705, 375], [750, 330], [866, 330]] },
    { from: 'checkout', to: 'queue', d: [[290, 330], [392, 330], [412, 350], [412, 400], [432, 420], [580, 420]] },
    { from: 'payments', to: 'card-network', d: [[580, 250], [866, 250]] },
    { from: 'inventory', to: 'orders-db', d: [[580, 330], [866, 330]] },
    { from: 'notify', to: 'queue', d: [[580, 420], [866, 420]] },
  ],
}
export const TALL: Layout = {
  box: '0 -6 372 440', w: 86, h: 40, font: 12.5,
  at: {
    gateway: [186, 26], search: [46, 120], catalog: [139, 120], cart: [233, 120], checkout: [326, 120],
    'products-db': [93, 214], cache: [186, 214], payments: [139, 316], inventory: [233, 316], queue: [326, 316],
    'card-network': [139, 402], 'orders-db': [233, 402], notify: [326, 402],
  },
  tracks: [
    { from: 'gateway', to: 'search', d: [[186, 26], [186, 62], [176, 72], [56, 72], [46, 82], [46, 120]] },
    { from: 'gateway', to: 'catalog', d: [[186, 26], [186, 62], [176, 72], [149, 72], [139, 82], [139, 120]] },
    { from: 'gateway', to: 'cart', d: [[186, 26], [186, 62], [196, 72], [223, 72], [233, 82], [233, 120]] },
    { from: 'gateway', to: 'checkout', d: [[186, 26], [186, 62], [196, 72], [316, 72], [326, 82], [326, 120]] },
    { from: 'search', to: 'products-db', d: [[46, 120], [46, 156], [56, 166], [83, 166], [93, 176], [93, 214]] },
    { from: 'catalog', to: 'products-db', d: [[139, 120], [139, 156], [129, 166], [103, 166], [93, 176], [93, 214]] },
    { from: 'catalog', to: 'cache', d: [[139, 120], [139, 156], [149, 166], [176, 166], [186, 176], [186, 214]] },
    { from: 'cart', to: 'cache', d: [[233, 120], [233, 156], [223, 166], [196, 166], [186, 176], [186, 214]] },
    { from: 'checkout', to: 'payments', d: [[326, 120], [326, 252], [316, 262], [149, 262], [139, 272], [139, 316]] },
    { from: 'checkout', to: 'inventory', d: [[326, 120], [326, 252], [316, 262], [243, 262], [233, 272], [233, 316]] },
    { from: 'checkout', to: 'orders-db', d: [[326, 120], [326, 252], [316, 262], [290, 262], [280, 272], [280, 350], [270, 360], [243, 360], [233, 370], [233, 402]] },
    { from: 'checkout', to: 'queue', d: [[326, 120], [326, 316]] },
    { from: 'payments', to: 'card-network', d: [[139, 316], [139, 402]] },
    { from: 'inventory', to: 'orders-db', d: [[233, 316], [233, 402]] },
    { from: 'notify', to: 'queue', d: [[326, 316], [326, 402]] },
  ],
}
