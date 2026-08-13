const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  console.log('Starting Android simulation testing...');
  const pixel5 = devices['Pixel 5'];
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...pixel5,
  });
  const page = await context.newPage();

  const outDir = path.join(__dirname, 'android_screenshots');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir);
  }

  // Go to homepage
  console.log('Navigating to homepage...');
  await page.goto('http://localhost:3001/#/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, '00_homepage.png') });

  // Get all tools
  const tools = [
    'merge', 'split', 'compress', 'convert', 'edit', 
    'organize', 'forms', 'crop', 'stamps', 'security', 'scan', 'repair'
  ];

  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    console.log(`Navigating to tool: ${tool}...`);
    await page.goto(`http://localhost:3001/#${tool}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000); // Wait for transition
    await page.screenshot({ path: path.join(outDir, `${(i + 1).toString().padStart(2, '0')}_${tool}.png`) });
  }

  await browser.close();
  console.log('Screenshots captured successfully in android_screenshots folder.');
})();
