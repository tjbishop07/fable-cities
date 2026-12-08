/** Weekly road maintenance per metre, in city currency units. */
export const ROAD_UPKEEP = { local: 0.30, avenue: 0.64, highway: 1.01, path: 0.07, default: 0.30 };

/** Service purchase cost and weekly upkeep in city units, radius in metres, capacity in people. */
export const SERVICE_TYPES = {
  power: {
    id: 'power', name: 'Coal Power Plant', group: 'utilities', network: 'power', radius: 0, capacity: 9000,
    cost: 120000, upkeep: 1150, workers: 40, w: 60, d: 42, height: 22, color: 0xf4b942, icon: '⚡',
    description: 'Supplies electricity to homes and businesses on connected roads.',
  },
  water: {
    id: 'water', name: 'Water Tower', group: 'utilities', network: 'water', radius: 0, capacity: 6000,
    cost: 32000, upkeep: 260, workers: 6, w: 18, d: 18, height: 27, color: 0x4fc3f7, icon: '💧',
    description: 'Pumps fresh water along connected roads.',
  },
  wind: {
    id: 'wind', name: 'Small Wind Turbine', group: 'utilities', network: 'power', radius: 0, capacity: 1200,
    cost: 16000, upkeep: 120, workers: 2, w: 16, d: 12, height: 32, color: 0xf4b942, icon: '⚡',
    description: 'Generates electricity for up to 1,200 people on connected roads.',
  },
  sewage: {
    id: 'sewage', name: 'Sewage Treatment Plant', group: 'utilities', radius: 600, capacity: 7000,
    cost: 60000, upkeep: 480, workers: 12, w: 46, d: 38, height: 8, color: 0x8d6e63, icon: '🚰',
    description: 'Treats waste water. Keep it away from housing.',
  },
  garbage: {
    id: 'garbage', name: 'Landfill Site', group: 'utilities', radius: 560, capacity: 7000,
    cost: 45000, upkeep: 420, workers: 18, w: 64, d: 50, height: 7, color: 0x9ccc65, icon: '🗑',
    description: 'Collects household and industrial garbage.',
  },
  police: {
    id: 'police', name: 'Police Station', group: 'safety', radius: 400, capacity: 4500,
    cost: 50000, upkeep: 590, workers: 30, w: 30, d: 22, height: 9.5, color: 0x5c6bc0, icon: '🚓',
    description: 'Reduces crime and raises land value nearby.',
  },
  fire: {
    id: 'fire', name: 'Fire House', group: 'safety', radius: 380, capacity: 4500,
    cost: 42000, upkeep: 560, workers: 24, w: 30, d: 24, height: 9.5, color: 0xef5350, icon: '🚒',
    description: 'Fire protection for homes and businesses.',
  },
  health: {
    id: 'health', name: 'Medical Clinic', group: 'wellbeing', radius: 420, capacity: 4000,
    cost: 70000, upkeep: 820, workers: 40, w: 36, d: 26, height: 13.5, color: 0xffffff, icon: '🏥',
    description: 'Healthcare keeps citizens healthy and happy.',
  },
  education: {
    id: 'education', name: 'Elementary School', group: 'wellbeing', radius: 360, capacity: 3000,
    cost: 55000, upkeep: 720, workers: 26, w: 44, d: 28, height: 8.5, color: 0xffa726, icon: '🏫',
    description: 'Educated citizens fill office jobs and earn more.',
  },
};
