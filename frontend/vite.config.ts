import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'

export default defineConfig(({mode})=>{
  const review=mode==='public-review'
  if(review && !existsSync('.public-review/review-data/review-manifest.json'))throw new Error('Build the local public review bundle first. No publication artifact is approved.')
  const full=mode==='public-full'
  if(full&&!existsSync('.public-release-generated/release-data/release-info.json'))throw new Error('Run npm run build:public-full with the explicitly packaged release archive first.')
  return {
    plugins:[react()],
    publicDir:review?'.public-review':full?'.public-release-generated':false,
    build:{outDir:review?'dist-public-review':mode==='public-reports'?'dist-public-reports':full?'dist-public-full':'dist'},
    server:{port:5173,strictPort:true},
  }
})
