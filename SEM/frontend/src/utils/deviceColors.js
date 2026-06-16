export const getAccentColor = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--orange').trim() || '#F5631A'

export const generatePalette = (baseColor, count = 10) => {
  const hex2hsl = (hex) => {
    let r = parseInt(hex.slice(1,3),16)/255
    let g = parseInt(hex.slice(3,5),16)/255
    let b = parseInt(hex.slice(5,7),16)/255
    const max = Math.max(r,g,b), min = Math.min(r,g,b)
    let h, s, l = (max+min)/2
    if (max === min) { h = s = 0 }
    else {
      const d = max-min; s = l > 0.5 ? d/(2-max-min) : d/(max+min)
      switch (max) {
        case r: h = ((g-b)/d + (g<b?6:0))/6; break
        case g: h = ((b-r)/d + 2)/6; break
        case b: h = ((r-g)/d + 4)/6; break
      }
    }
    return [h*360, s*100, l*100]
  }

  const hsl2hex = (h, s, l) => {
    s /= 100; l /= 100
    const a = s * Math.min(l, 1-l)
    const f = n => {
      const k = (n+h/30)%12
      const c = l - a*Math.max(Math.min(k-3, 9-k, 1), -1)
      return Math.round(255*c).toString(16).padStart(2, '0')
    }
    return `#${f(0)}${f(8)}${f(4)}`
  }

  const [h, s, l] = hex2hsl(baseColor)
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

  const variations = [
    [h,           s,       l       ],
    [h,           s*0.7,   l+15    ],
    [h,           s*1.2,   l-10    ],
    [(h+30)%360,  s*0.8,   l       ],
    [(h-20+360)%360, s*0.9, l+8   ],
    [h,           s*0.5,   l+20    ],
    [h,           s*1.1,   l-15    ],
    [(h+15)%360,  s,       l+5     ],
    [(h-10+360)%360, s*0.85, l-5  ],
    [h,           s*0.6,   l+10    ],
  ]

  return variations.slice(0, count).map(([h, s, l]) =>
    hsl2hex(h, clamp(s, 0, 100), clamp(l, 10, 90))
  )
}

const colorCache = {}

export const getDeviceColor = (deviceId) => {
  if (!colorCache[deviceId]) {
    const palette = generatePalette(getAccentColor())
    const index = Object.keys(colorCache).length % palette.length
    colorCache[deviceId] = palette[index]
  }
  return colorCache[deviceId]
}

export const clearColorCache = () => {
  Object.keys(colorCache).forEach(k => delete colorCache[k])
}

export const getCircuitColor = (circuit) => {
  const palette = generatePalette(getAccentColor())
  const circuits = ['hvac', 'lighting', 'computers', 'kitchen', 'meeting_room', 'main', 'other']
  const index = circuits.indexOf(circuit)
  return palette[index >= 0 ? index : palette.length - 1]
}
