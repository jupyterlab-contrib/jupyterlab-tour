import { JupyterFrontEnd } from '@jupyterlab/application';
import {
  INotebookTracker,
  Notebook,
  NotebookModel,
  NotebookPanel
} from '@jupyterlab/notebook';
import { ISettingRegistry } from '@jupyterlab/settingregistry';
import { CommandRegistry } from '@lumino/commands';
import { PromiseDelegate, ReadonlyJSONObject } from '@lumino/coreutils';
import { DocumentRegistry } from '@jupyterlab/docregistry';
import { ServerConnection } from '@jupyterlab/services';
import {
  CodeMirrorEditorFactory,
  CodeMirrorMimeTypeService,
  EditorLanguageRegistry
} from '@jupyterlab/codemirror';
import { Signal } from '@lumino/signaling';
import 'jest';
import { CommandIDs, NOTEBOOK_ID, WELCOME_ID } from '../constants';
import plugin from '../index';
import {
  INotebookTourManager,
  ITour,
  ITourManager,
  IUserTourManager,
  NS
} from '../tokens';
import * as nbformat from '@jupyterlab/nbformat';

import { YNotebook } from '@jupyter/ydoc';

const DEFAULT_TOURS_SIZE = 2;

const [corePlugin, userPlugin, notebookPlugin, defaultsPlugin] = plugin;

async function mockFetch(
  input: RequestInfo,
  init?: RequestInit | undefined
): Promise<Response> {
  if (
    !(
      typeof input == 'object' &&
      input.url.match(/api\/config\/jupyterlabtourplugin/) != null
    )
  ) {
    throw new Error(`cannot handle ${input}`);
  }

  return {
    status: 200,
    json: async () => {
      return {};
    }
  } as any;
}

function mockApp(): Partial<JupyterFrontEnd> {
  return {
    commands: new CommandRegistry(),
    restored: Promise.resolve(),
    docRegistry: new DocumentRegistry(),
    serviceManager: {
      serverSettings: ServerConnection.makeSettings({ fetch: mockFetch })
    } as any
  };
}

function aTour(): ITour {
  return {
    id: 'test-jupyterlab-tour:welcome',
    label: 'Welcome Tour',
    hasHelpEntry: true,
    steps: [
      {
        content: 'Tours of Jupyter',
        placement: 'auto',
        target: '#jp-MainLogo',
        title: 'Jupyter'
      },
      {
        content:
          'The following tour will point out some of the main UI components within JupyterLab.',
        placement: 'right',
        target: '#jp-main-dock-panel',
        title: 'Welcome to Jupyter Lab!'
      },
      {
        content:
          'This is the main content area where notebooks and other content can be viewed and edited.',
        placement: 'center',
        target: '#jp-main-dock-panel',
        title: 'Main Content'
      }
    ]
  };
}

function mockSettingRegistry(autoLaunchDefaultTours = true): ISettingRegistry {
  const settings: ISettingRegistry.ISettings = {
    composite: {
      autoLaunchDefaultTours,
      tours: [aTour() as any as ReadonlyJSONObject]
    },
    get: (key: string) => ({ composite: (settings.composite as any)[key] })
  } as any;
  (settings as any)['changed'] = new Signal<any, any>(settings);

  return {
    load: async (): Promise<any> => settings as any
  } as any;
}

function mockNbTracker(): Partial<INotebookTracker> {
  const nbTracker: Partial<INotebookTracker> = {};
  (nbTracker as any).widgetAdded = new Signal<any, any>(nbTracker);
  return nbTracker;
}

describe(corePlugin.id, () => {
  describe('activation', () => {
    it('should create add-tour command', () => {
      const app = mockApp();
      corePlugin.activate(app as any);

      expect(app.commands?.hasCommand(CommandIDs.addTour)).toEqual(true);
    });
  });

  describe('commands', () => {
    describe(`${CommandIDs.addTour}`, () => {
      it('should add a tour command', async () => {
        const app = mockApp();
        const manager = corePlugin.activate(app as any) as ITourManager;
        expect(manager.tours.size).toEqual(0);

        const tour = await app.commands?.execute(CommandIDs.addTour, {
          tour: aTour() as any as ReadonlyJSONObject
        });

        expect(manager.tours.size).toEqual(1);
        expect(tour).toBeTruthy();
        expect(manager.tours.get(tour.id)).toBeTruthy();
      });
    });
  });
});

describe(userPlugin.id, () => {
  describe('activation', () => {
    it('should have userTours', async () => {
      const app = mockApp();
      const manager = corePlugin.activate(app as any) as ITourManager;
      const settings = mockSettingRegistry();
      const userManager = userPlugin.activate(
        app as any,
        settings,
        manager
      ) as IUserTourManager;
      await userManager.ready;
      expect(userManager.tourManager.tours.size).toBe(1);
    });
  });

  describe('settings', () => {
    it('should react to settings', async () => {
      const app = mockApp();
      const manager = corePlugin.activate(app as any) as ITourManager;
      const settingsRegistry = mockSettingRegistry();
      const userManager = userPlugin.activate(
        app as any,
        settingsRegistry,
        manager
      ) as IUserTourManager;
      await userManager.ready;
      const settings = await settingsRegistry.load('whatever');
      (settings as any).composite = { tours: [] };
      (settings as any).changed.emit(void 0);
      expect(userManager.tourManager.tours.size).toBe(0);
    });
  });
});

describe(notebookPlugin.id, () => {
  describe('activation', () => {
    it('should activate', async () => {
      const app = mockApp();
      const manager = corePlugin.activate(app as any) as ITourManager;
      const nbTracker = mockNbTracker();
      const notebookTourManager = notebookPlugin.activate(
        app as any,
        nbTracker,
        manager
      ) as INotebookTourManager;
      const languages = new EditorLanguageRegistry();
      const factoryService = new CodeMirrorEditorFactory({
        languages
      });
      const mimeTypeService = new CodeMirrorMimeTypeService(languages);
      const editorFactory = factoryService.newInlineEditor;
      const notebook = new Notebook({
        rendermime: null as any,
        mimeTypeService,
        contentFactory: new NotebookPanel.ContentFactory({ editorFactory })
      });
      const sharedModel = YNotebook.create({
        data: {
          nbformat: nbformat.MAJOR_VERSION,
          nbformat_minor: nbformat.MINOR_VERSION,
          metadata: {
            kernelspec: { name: '', display_name: '' },
            language_info: { name: '' }
          }
        }
      });
      const model = new NotebookModel({ sharedModel });
      notebook.model = model;
      notebookTourManager.addNotebook(notebook);
      expect(notebookTourManager.tourManager.tours.size).toBe(0);

      let changed = new PromiseDelegate<void>();
      notebookTourManager.notebookToursChanged.connect(() => changed.resolve());
      model.setMetadata(NS, { tours: [aTour() as unknown as ReadonlyJSONObject] });
      await changed.promise;
      changed = new PromiseDelegate<void>();
      expect(notebookTourManager.tourManager.tours.size).toBe(1);
      model.deleteMetadata(NS);
      await changed.promise;
      expect(notebookTourManager.tourManager.tours.size).toBe(0);
    });
  });
});

describe(defaultsPlugin.id, () => {
  describe('activation', () => {
    it('should activate', () => {
      const app = mockApp();
      const manager = corePlugin.activate(app as any) as ITourManager;
      defaultsPlugin.activate(app as any, manager);
      expect(manager.tours.size).toEqual(DEFAULT_TOURS_SIZE);
    });
  });

  describe('settings', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    async function activateDefaults(settings?: ISettingRegistry): Promise<{
      manager: ITourManager;
      launch: jest.SpyInstance;
    }> {
      const app = mockApp();
      const manager = corePlugin.activate(app as any) as ITourManager;
      const launch = jest.spyOn(manager, 'launch').mockResolvedValue();
      const nbTracker = mockNbTracker();
      defaultsPlugin.activate(app as any, manager, settings, nbTracker);
      await jest.advanceTimersByTimeAsync(0);
      (nbTracker as any).widgetAdded.emit(void 0);
      await jest.advanceTimersByTimeAsync(3000);
      return { manager, launch };
    }

    it('should offer the default tours without a setting registry', async () => {
      const { launch } = await activateDefaults();
      expect(launch).toHaveBeenCalledWith([NOTEBOOK_ID], false);
      expect(launch).toHaveBeenCalledWith([WELCOME_ID], false);
    });

    it('should offer the default tours if auto-launch is enabled', async () => {
      const { launch } = await activateDefaults(mockSettingRegistry(true));
      expect(launch).toHaveBeenCalledWith([NOTEBOOK_ID], false);
      expect(launch).toHaveBeenCalledWith([WELCOME_ID], false);
    });

    it('should not offer the default tours if auto-launch is disabled', async () => {
      const { manager, launch } = await activateDefaults(mockSettingRegistry(false));
      expect(launch).not.toHaveBeenCalled();
      expect(manager.tours.size).toEqual(DEFAULT_TOURS_SIZE);
    });

    it('should offer the default tours if the settings fail to load', async () => {
      const settings = {
        load: async (): Promise<any> => {
          throw new Error('failed to load');
        }
      } as any;
      const { launch } = await activateDefaults(settings);
      expect(launch).toHaveBeenCalledWith([NOTEBOOK_ID], false);
      expect(launch).toHaveBeenCalledWith([WELCOME_ID], false);
    });
  });
});
