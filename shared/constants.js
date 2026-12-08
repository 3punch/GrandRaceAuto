/* =========================================================
   Grand Race Auto — shared constants & track data
   Loaded both by the Node server and by the browser.
   ========================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TICK_RATE = 30;              // physics ticks per second
  const SNAPSHOT_RATE = 20;          // network snapshots per second
  const STEP = 1 / TICK_RATE;

  const CAR = {
    length: 46,                      // px
    halfLength: 23,
    halfWidth: 12,
    mass: 1,
    enginePower: 760,
    reversePower: 330,
    maxSpeed: 760,                   // px / second
    brakePower: 900,
    rollingFriction: 2.4,
    airFriction: 0.0016,
    steerBase: 2.75,                 // rad/s  at reference speed
    steerSpeedRef: 330,
    gripFront: 118,                  // lateral grip (px/s^2-ish), tuned for feel
    gripRear: 96,
    boostTopSpeed: 1.28,
    boostThrust: 1.8
  };

  /* Asphalt-style 3-tier nitro: blue → purple → orange.
     A fuller bottle unlocks a stronger burst tier. */
  const BOOST_TIERS = [
    { top: 1.17, thrust: 1.50, drain: 0.20 },
    { top: 1.30, thrust: 1.95, drain: 0.30 },
    { top: 1.45, thrust: 2.40, drain: 0.44 }
  ];

  const TRACK_HALF_WIDTH = 86;       // road half width in px
  const WALL_RESTITUTION = 0.32;
  const LAPS_DEFAULT = 3;
  const MAX_PLAYERS = 8;
  const NAME_MAX = 14;

  const PALETTE = [
    '#ff3b3b', '#29a3ff', '#ffd23b', '#3bff8b', '#ff7b29',
    '#c05bff', '#ff4fd8', '#25e3d6', '#b6ff3b', '#ffffff'
  ];

  /* ---------------------------------------------------------
     TRACKS
     Centerline points are in world coordinates.
     start is the distance along the centerline where the
     start / finish line lives.
     --------------------------------------------------------- */
  const TRACKS = {
    sunset: {
      id: 'sunset',
      name: 'Sunset Circuit',
      nameFa: 'پیست غروب',
      laps: 3,
      halfWidth: 92,
      scale: 1.55,
      theme: {
        bg: '#080d1a',
        bgLight: '#1a2a44',
        grass: '#16281f',
        grassAlt: '#0f201a',
        road: '#23283a',
        roadEdge: '#6b7699',
        line: 'rgba(255,255,255,0.58)',
        grade: 'sunset',
        sky: ['#1b2140', '#3a2b57', '#7b3f6b']
      },
      start: 0,
      // smooth, flowing circuit
      points: [
        [760, 1750], [1500, 1740], [2080, 1660], [2470, 1420],
        [2620, 1080], [2440, 790], [2030, 700], [1730, 900],
        [1450, 1000], [1130, 880], [860, 640], [520, 560],
        [260, 760], [230, 1080], [420, 1330], [760, 1750]
      ]
    },

    canyon: {
      id: 'canyon',
      name: 'Canyon Rush',
      nameFa: 'دره سرعت',
      laps: 3,
      halfWidth: 84,
      scale: 1.75,
      theme: {
        bg: '#1d0d07',
        bgLight: '#5a2b12',
        grass: '#542814',
        grassAlt: '#40200f',
        road: '#2b2f3d',
        roadEdge: '#8d96ad',
        line: 'rgba(255,236,180,0.55)',
        grade: 'canyon',
        sky: ['#1d0f08', '#4a2413', '#a4562a']
      },
      start: 0,
      radial: {
        cx: 1460, cy: 1080,
        waves: [[1, 70, 0.4], [2, 120, 1.9], [3, 55, 0.7], [4, 30, 2.4], [5, 26, 0.2]],
        base: 640
      }
    },

    neon: {
      id: 'neon',
      name: 'Neon Harbor',
      nameFa: 'بندر نئون',
      laps: 4,
      halfWidth: 80,
      scale: 1.8,
      theme: {
        bg: '#04030c',
        bgLight: '#1a1050',
        grass: '#0b0b26',
        grassAlt: '#0d0d33',
        road: '#1e2138',
        roadEdge: '#4a4aff',
        line: 'rgba(80,255,255,0.62)',
        grade: 'neon',
        night: true,
        sky: ['#05030f', '#151047', '#3b1a7a']
      },
      start: 0,
      radial: {
        cx: 1480, cy: 1090,
        waves: [[1, 40, 2.2], [2, 95, 0.3], [3, 70, 1.2], [5, 30, 2.0], [7, 20, 0.6]],
        base: 650
      }
    },

    night: {
      id: 'night',
      name: 'Night Run',
      nameFa: 'شب‌گرد',
      laps: 3,
      halfWidth: 92,
      scale: 1.5,
      theme: {
        bg: '#03040c',
        bgLight: '#131a3a',
        grass: '#0a0f1c',
        grassAlt: '#0c1220',
        road: '#20253a',
        roadEdge: '#6ef0ff',
        line: 'rgba(255,255,255,0.7)',
        grade: 'night',
        night: true,
        sky: ['#03040c', '#0d1430', '#232a55']
      },
      start: 0,
      radial: {
        cx: 1480, cy: 1090,
        waves: [[2, 66, 0.8], [3, 74, 2.0], [4, 34, 1.1], [6, 20, 2.8], [8, 11, 0.4]],
        base: 760
      }
    }
  };

  return {
    TICK_RATE, SNAPSHOT_RATE, STEP, CAR, BOOST_TIERS, TRACKS,
    TRACK_HALF_WIDTH, WALL_RESTITUTION, LAPS_DEFAULT,
    MAX_PLAYERS, NAME_MAX, PALETTE
  };
});
