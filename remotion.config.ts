import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('png');
Config.setOverwriteOutput(true);
const requestedGl = process.env.REMOTION_GL === 'angle' ? 'angle' : 'swangle';
Config.setChromiumOpenGlRenderer(requestedGl);
if (requestedGl === 'swangle') {
  Config.setChromiumFlags({
    'enable-unsafe-swiftshader': true,
  });
}
