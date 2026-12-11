import { text } from 'node:stream/consumers';
import { buildBoard, readConfig, readSeedRecords } from './build.mjs';

try {
  const { configFile, outDir, systems } = JSON.parse(await text(process.stdin));
  const config = readConfig(configFile);
  const records = new Map(readSeedRecords(config).map((record) => [record.id, record]));
  for (const record of systems) records.set(record.id, record);
  const result = await buildBoard({ config, outDir, designSystems: [...records.values()] });
  console.log(`Built ${result.screens} screens in ${outDir}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
