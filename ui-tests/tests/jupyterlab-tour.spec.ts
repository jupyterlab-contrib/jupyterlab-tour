import { expect, galata, test } from '@jupyterlab/galata';
import { advanceTour } from './_testutils';

test('should run the welcome tour', async ({ page }) => {
  await page.getByRole('button', { name: 'Start now' }).click();
  await advanceTour(page, 8);
  await expect
    .soft(page.locator('.react-joyride__tooltip h1'))
    .toHaveText('Command Palette');
  await page.getByLabel('Done').click();
});

test('should run the notebook tour', async ({ page }) => {
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByText('New', { exact: true }).click();
  await page.locator('#jp-mainmenu-file-new').getByText('Notebook').click();
  await page.locator('.jp-Dialog').waitFor();
  const kernelSelector = page.getByRole('button', { name: 'Select Kernel' });
  if ((await kernelSelector.count()) > 0) {
    await kernelSelector.click();
  } else {
    await page.getByRole('button', { name: 'Select', exact: true }).click();
  }

  const nth = (await page.getByRole('alert').count()) === 2 ? 1 : 0;
  await page.getByRole('button', { name: 'Start now' }).nth(nth).click();
  await advanceTour(page, 9);
  await expect
    .soft(page.locator('.react-joyride__tooltip p'))
    .toHaveText('Metadata (like tags) can be added to cells through this tab.');
  await page.getByLabel('Done').click();
});

test.describe('without auto-launch', () => {
  test.use({
    autoGoto: false,
    mockSettings: {
      ...galata.DEFAULT_SETTINGS,
      'jupyterlab-tour:user-tours': {
        autoLaunchDefaultTours: false
      }
    }
  });

  test('should only start the welcome tour from the help menu', async ({ page }) => {
    // Forget the tours seen in the other tests
    await page.route(/api\/config\/jupyterlabtourplugin/, route =>
      route.fulfill({ json: {} })
    );
    await page.goto();

    // The notification for the welcome tour shows 3s after the application is restored
    await page.waitForTimeout(5000);
    await expect(page.getByRole('button', { name: 'Start now' })).toHaveCount(0);

    await page.getByRole('menuitem', { name: 'Help' }).click();
    await page.locator('#jp-mainmenu-help').getByText('Welcome Tour').click();
    await expect(page.locator('.react-joyride__tooltip h1')).toHaveText(
      'Welcome to JupyterLab!'
    );
  });
});
