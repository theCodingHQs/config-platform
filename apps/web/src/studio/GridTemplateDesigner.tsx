import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Save,
  Upload,
  Download,
  Undo2,
  Redo2,
  AlertTriangle,
  Check,
  RefreshCw,
  AlertCircle,
  FileSpreadsheet,
  Layers,
  Database,
  Unlink,
  Link as LinkIcon,
  Eye,
  Edit3,
  Plus,
  Trash2,
  Table,
  Sliders,
  Play,
  Calculator,
  X,
  BarChart3,
  PieChart,
  LineChart,
  AreaChart,
  CheckSquare,
} from 'lucide-react';
import {
  getExportTemplate,
  updateExportTemplate,
  publishExportTemplate,
  downloadExportTemplateRenderPreview,
  fetchExportTemplatePreviewData,
  fetchDatasetPreview,
  type ExportTemplateItem,
} from '../api/client';
import {
  validateGridCaps,
  validateGridFormulas,
  detectUnsupportedContent,
  buildGridStarterTemplate,
  describeGridStarter,
  GRID_STARTER_TEMPLATES,
  type GridStarterTemplateId,
  type GridExportTemplateDefinition,
  type GridRegionDefinition,
  type GridDatasetDefinition,
  type GridDatasetJoin,
  type GridDatasetField,
  type GridDatasetAggregate,
  type GridParameterDefinition,
  type GridChartDefinition,
  type ChartRenderData,
  CHART_LIMITS,
} from '@config-platform/schema';
import { gridTemplateToUniver, univerToGridTemplate } from './export-grid/univer-adapter';
import { ChartEditorModal } from './export-grid/ChartEditorModal';
import { DatasetRowsEditor } from './export-grid/DatasetRowsEditor';
import { datasetFieldOptions } from './export-grid/dataset-field-options';
import { FileNameSetting } from './export-grid/FileNameSetting';
import { datasetRowKeys } from './export-grid/dataset-keys';
import { loadDatasetChartData } from './export-grid/dataset-chart-data';
import { useLeaveGuard } from '../components/use-leave-guard';
import { DatasetGroupingEditor } from './export-grid/DatasetGroupingEditor';
import { GroupedRowFields } from './export-grid/GroupedRowFields';
import { ChartOverlayCanvas, GridChartFloatDomCard, createChartDataStore } from './export-grid/ChartOverlayCanvas';
import { useOptionalMetadata } from '../context/metadata-context';
import { ShareButton } from '../library/ShareButton';
import { SharedTemplateChooser } from '../library/SharedTemplateChooser';
import { MyExportLayouts } from './MyExportLayouts';
import { useTheme } from '../context/theme-context';
import { useOptionalAppBar } from '../context/app-bar-context';

// Univer styles
import '@univerjs/design/lib/index.css';
import '@univerjs/ui/lib/index.css';
import '@univerjs/docs-ui/lib/index.css';
import '@univerjs/sheets-ui/lib/index.css';
import '@univerjs/sheets-formula-ui/lib/index.css';
import '@univerjs/sheets-numfmt-ui/lib/index.css';
import '@univerjs/drawing-ui/lib/index.css';
import '@univerjs/sheets-drawing-ui/lib/index.css';
import '@univerjs/sheets-data-validation-ui/lib/index.css';
import '@univerjs/sheets-conditional-formatting-ui/lib/index.css';

// Univer Facade
import '@univerjs/core/facade';
import '@univerjs/ui/facade';
import '@univerjs/sheets/facade';
import '@univerjs/sheets-drawing-ui/facade';
import { FUniver } from '@univerjs/core/facade';

// Univer core classes
import {
  Univer,
  LocaleType,
  UniverInstanceType,
  ICommandService,
  IUniverInstanceService,
  CommandType,
  UndoCommand,
  RedoCommand,
  mergeLocales,
  ThemeService,
} from '@univerjs/core';
import { defaultTheme } from '@univerjs/presets';
import { UniverRenderEnginePlugin, IRenderManagerService } from '@univerjs/engine-render';
import { UniverFormulaEnginePlugin, FUNCTION_LIST } from '@univerjs/engine-formula';
import { UniverDocsPlugin } from '@univerjs/docs';
import { UniverDocsUIPlugin } from '@univerjs/docs-ui';
import { UniverSheetsPlugin } from '@univerjs/sheets';
import { UniverSheetsFormulaPlugin, CalculationMode } from '@univerjs/sheets-formula';
import { UniverSheetsNumfmtPlugin } from '@univerjs/sheets-numfmt';
import { IMenuManagerService, MenuItemType, UniverUIPlugin, CanvasFloatDomService, type MenuSchemaType } from '@univerjs/ui';
import { UniverSheetsUIPlugin, SheetScrollManagerService, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import { UniverSheetsFormulaUIPlugin } from '@univerjs/sheets-formula-ui';
import { UniverSheetsNumfmtUIPlugin } from '@univerjs/sheets-numfmt-ui';
import { UniverDrawingPlugin } from '@univerjs/drawing';
import { UniverDrawingUIPlugin } from '@univerjs/drawing-ui';
import { UniverSheetsDrawingPlugin } from '@univerjs/sheets-drawing';
import { UniverSheetsDrawingUIPlugin } from '@univerjs/sheets-drawing-ui';
import { UniverDataValidationPlugin } from '@univerjs/data-validation';
import {
  UniverSheetsDataValidationPlugin,
  SheetDataValidationModel,
  AddSheetDataValidationCommand,
} from '@univerjs/sheets-data-validation';
import { UniverSheetsDataValidationUIPlugin } from '@univerjs/sheets-data-validation-ui';
import SheetsDataValidationEnUS from '@univerjs/sheets-data-validation/locale/en-US';
import SheetsDataValidationUIEnUS from '@univerjs/sheets-data-validation-ui/locale/en-US';
import {
  UniverSheetsConditionalFormattingPlugin,
  ConditionalFormattingRuleModel,
} from '@univerjs/sheets-conditional-formatting';
import { UniverSheetsConditionalFormattingUIPlugin } from '@univerjs/sheets-conditional-formatting-ui';
import SheetsConditionalFormattingEnUS from '@univerjs/sheets-conditional-formatting/locale/en-US';
import SheetsConditionalFormattingUIEnUS from '@univerjs/sheets-conditional-formatting-ui/locale/en-US';
import SheetsEnUS from '@univerjs/sheets/locale/en-US';
import SheetsUIEnUS from '@univerjs/sheets-ui/locale/en-US';
import UIEnUS from '@univerjs/ui/locale/en-US';
import FormulaEnUS from '@univerjs/engine-formula/locale/en-US';
import DocsUIEnUS from '@univerjs/docs-ui/locale/en-US';
import DesignEnUS from '@univerjs/design/locale/en-US';
import SheetsFormulaEnUS from '@univerjs/sheets-formula/locale/en-US';
import SheetsFormulaUIEnUS from '@univerjs/sheets-formula-ui/locale/en-US';
import SheetsNumfmtUIEnUS from '@univerjs/sheets-numfmt-ui/locale/en-US';
import DrawingUIEnUS from '@univerjs/drawing-ui/locale/en-US';
import SheetsDrawingUIEnUS from '@univerjs/sheets-drawing-ui/locale/en-US';

const CUSTOM_RIBBON_TABS = [
  {
    key: 'ribbon.insert',
    title: 'Insert',
    groups: [{
      key: 'ribbon.insert.edit',
      items: [
        { id: 'config-platform.command.ribbon.insert-chart', title: 'Insert Chart', action: 'charts' },
        { id: 'config-platform.command.ribbon.insert-checkbox', title: 'Insert Checkboxes', action: 'checkboxes' },
        { id: 'config-platform.command.ribbon.insert-starter', title: 'Starter Templates', action: 'starterTemplates' },
        { id: 'config-platform.command.ribbon.insert-datasets', title: 'Add or Edit Datasets', action: 'datasets' },
        { id: 'config-platform.command.ribbon.insert-regions', title: 'Repeating Regions', action: 'regions' },
      ],
    }],
  },
  {
    key: 'ribbon.data',
    title: 'Data',
    groups: [{
      key: 'ribbon.data.organization',
      items: [
        { id: 'config-platform.command.ribbon.data-datasets', title: 'Datasets', action: 'datasets' },
        { id: 'config-platform.command.ribbon.data-fields', title: 'Available Fields', action: 'fields' },
        { id: 'config-platform.command.ribbon.data-preview', title: 'Preview with Data', action: 'previewData' },
      ],
    }],
  },
  {
    key: 'ribbon.page-layout',
    title: 'Page Layout',
    groups: [{
      key: 'ribbon.page-layout.options',
      items: [
        { id: 'config-platform.command.ribbon.layout-regions', title: 'Configure Repeating Regions', action: 'regions' },
        { id: 'config-platform.command.ribbon.layout-design', title: 'Return to Design View', action: 'designView' },
      ],
    }],
  },
  {
    key: 'ribbon.review',
    title: 'Review',
    groups: [{
      key: 'ribbon.review.validation',
      items: [
        { id: 'config-platform.command.ribbon.review-validate', title: 'Validate Template', action: 'validate' },
        { id: 'config-platform.command.ribbon.review-bindings', title: 'Review Data Bindings', action: 'fields' },
      ],
    }],
  },
  {
    key: 'ribbon.export',
    title: 'Export',
    groups: [{
      key: 'ribbon.export.actions',
      items: [
        { id: 'config-platform.command.ribbon.export-save', title: 'Save Draft', action: 'saveDraft' },
        { id: 'config-platform.command.ribbon.export-download', title: 'Download XLSX Preview', action: 'downloadPreview' },
        { id: 'config-platform.command.ribbon.export-publish', title: 'Publish Template', action: 'publish' },
      ],
    }],
  },
] as const;

const NO_CHARTS: GridChartDefinition[] = [];

function buildCustomRibbonMenu(): MenuSchemaType {
  const ribbon: Record<string, MenuSchemaType> = {};
  CUSTOM_RIBBON_TABS.forEach((tab, tabIndex) => {
    const groups: Record<string, MenuSchemaType> = {};
    tab.groups.forEach((group, groupIndex) => {
      const items: Record<string, MenuSchemaType> = {};
      group.items.forEach((item, itemIndex) => {
        items[item.id] = {
          order: itemIndex,
          menuItemFactory: () => ({
            id: item.id,
            title: item.title,
            type: MenuItemType.BUTTON,
          }),
        };
      });
      groups[group.key] = { order: groupIndex, ...items };
    });
    ribbon[tab.key] = { order: tabIndex + 1, title: tab.title, ...groups };
  });
  return { ribbon };
}

export function GridTemplateDesigner() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const metadata = useOptionalMetadata();
  const { resolvedTheme } = useTheme();
  const appBar = useOptionalAppBar();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const univerRef = useRef<Univer | null>(null);
  const univerAPIRef = useRef<FUniver | null>(null);
  const workbookRef = useRef<any>(null);
  const commandServiceRef = useRef<any>(null);
  const ribbonActionsRef = useRef<Record<string, () => void>>({});
  const scrollManagerRef = useRef<any>(null);
  const skeletonManagerRef = useRef<any>(null);
  const scrollSubRef = useRef<any>(null);
  const floatDomsRef = useRef<Map<string, { id: string; dispose: () => void }>>(new Map());

  const [nativeFloatDomActive, setNativeFloatDomActive] = useState<boolean>(false);
  const [univerReadyCount, setUniverReadyCount] = useState<number>(0);

  // Live values for range-sourced charts, refreshed after every sheet mutation
  const chartDataStoreRef = useRef(createChartDataStore());
  // Dataset-sourced charts' real values while previewing with data (sample bars otherwise)
  const datasetChartDataRef = useRef<Map<string, ChartRenderData>>(new Map());
  const refreshLiveChartDataRef = useRef<() => void>(() => {});
  const liveChartRafRef = useRef<number | null>(null);
  const scheduleLiveChartRefresh = useCallback(() => {
    if (liveChartRafRef.current !== null) return;
    liveChartRafRef.current = requestAnimationFrame(() => {
      liveChartRafRef.current = null;
      refreshLiveChartDataRef.current();
    });
  }, []);

  const [sheetScroll, setSheetScroll] = useState<{ scrollX: number; scrollY: number }>({
    scrollX: 0,
    scrollY: 0,
  });

  const [gridBounds, setGridBounds] = useState<{
    gridLeft: number;
    gridTop: number;
    gridWidth?: number;
    gridHeight?: number;
  }>({
    gridLeft: 48,
    gridTop: 52,
  });

  const getCellCoordinates = useCallback((row: number, col: number) => {
    const skeleton = skeletonManagerRef.current?.getCurrentSkeleton?.();
    if (skeleton) {
      try {
        const x = skeleton.colStartX?.(col);
        const y = skeleton.rowStartY?.(row);
        if (typeof x === 'number' && !isNaN(x) && typeof y === 'number' && !isNaN(y)) {
          return { x, y };
        }
      } catch {
        // Fallback below
      }
    }
    return { x: col * 75, y: row * 24 };
  }, []);

  const handleForwardWheel = useCallback((e: React.WheelEvent) => {
    const container = containerRef.current;
    if (!container) return;
    const canvas = container.querySelector('canvas');
    if (canvas) {
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          deltaMode: e.deltaMode,
          clientX: e.clientX,
          clientY: e.clientY,
        })
      );
    }
  }, []);

  const [template, setTemplate] = useState<ExportTemplateItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [showStarterTemplates, setShowStarterTemplates] = useState(false);

  // View Mode: 'design' vs 'preview' (live tenant data preview)
  const [viewMode, setViewMode] = useState<'design' | 'preview'>('design');
  // Read by Univer callbacks and draft extraction, which outlive a render; set at each switch
  const viewModeRef = useRef<'design' | 'preview'>('design');
  const [loadingPreviewData, setLoadingPreviewData] = useState(false);
  // Charts of the hydrated preview: anchors and ranges shifted for the expanded data rows
  const [previewCharts, setPreviewCharts] = useState<GridChartDefinition[] | null>(null);

  // Side panel state: 'datasets' vs 'fields' vs 'regions' vs 'charts'
  const [sidePanelTab, setSidePanelTab] = useState<'datasets' | 'fields' | 'regions' | 'charts'>('datasets');
  const [showChartEditor, setShowChartEditor] = useState(false);
  const [editingChart, setEditingChart] = useState<GridChartDefinition | null>(null);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');

  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const selectedCellRef = useRef<{ row: number; col: number }>({ row: 0, col: 0 });
  const [selectedRange, setSelectedRange] = useState<{
    sheetId: string;
    startRow: number;
    startCol: number;
    endRow: number;
    endCol: number;
  }>({ sheetId: 'sheet_0', startRow: 0, startCol: 0, endRow: 0, endCol: 0 });

  const handleSelectionChange = useCallback((startRow: number, startCol: number, endRow?: number, endCol?: number) => {
    if (selectedCellRef.current.row !== startRow || selectedCellRef.current.col !== startCol) {
      selectedCellRef.current = { row: startRow, col: startCol };
      setSelectedCell({ row: startRow, col: startCol });
    }
    setSelectedRange((prev) => ({
      ...prev,
      startRow,
      startCol,
      endRow: endRow !== undefined ? endRow : startRow,
      endCol: endCol !== undefined ? endCol : startCol,
    }));
  }, []);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  // Closing the tab, a sidebar link or Back ask before unsaved work is lost
  const confirmLeave = useLeaveGuard(hasUnsavedChanges);
  const [unsupportedWarnings, setUnsupportedWarnings] = useState<string[]>([]);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const notificationTimerRef = useRef<number | null>(null);
  const [boundCellNotice, setBoundCellNotice] = useState<string | null>(null);

  // Dataset Preview state
  const [previewRows, setPreviewRows] = useState<any[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Form states for adding items in datasets
  const [newComputedName, setNewComputedName] = useState('');
  const [newComputedExpr, setNewComputedExpr] = useState('');
  const [newAggName, setNewAggName] = useState('');
  const [newAggFn, setNewAggFn] = useState<'sum' | 'avg' | 'min' | 'max' | 'count' | 'count_distinct'>('sum');
  const [newAggField, setNewAggField] = useState('');
  const [newParamName, setNewParamName] = useState('');
  const [newParamType, setNewParamType] = useState<string>('text');
  const [newParamRequired, setNewParamRequired] = useState(false);
  const [selectedRefFieldForJoin, setSelectedRefFieldForJoin] = useState('');

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (notificationTimerRef.current !== null) {
      window.clearTimeout(notificationTimerRef.current);
    }
    setNotification({ type, message });
    appBar?.showMessage({ type, message });
    notificationTimerRef.current = window.setTimeout(
      () => {
        setNotification(null);
        appBar?.clearMessage();
      },
      type === 'success' ? 4000 : 7000
    );
  };

  const dismissNotification = () => {
    if (notificationTimerRef.current !== null) {
      window.clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = null;
    }
    setNotification(null);
    appBar?.clearMessage();
  };

  useEffect(() => () => {
    if (notificationTimerRef.current !== null) {
      window.clearTimeout(notificationTimerRef.current);
    }
  }, []);

  // Automatically update boundCellNotice when selectedCell changes
  useEffect(() => {
    if (!selectedCell || !template) return;
    const sheet = template.draft?.kind === 'grid' ? template.draft.sheets?.[0] : null;
    const coord = `${selectedCell.row}:${selectedCell.col}`;
    const cell = sheet?.cells?.[coord];
    if (cell?.binding) {
      const b = cell.binding;
      const label = typeof b === 'object' ? b.displayLabel || b.fieldId || b.aggregateId || b.parameterId : String(b);
      setBoundCellNotice(`This cell is bound to ${label}; edit the binding in the panel.`);
      return;
    }

    // Check if cell is in a repeating region column
    const inRegion = (sheet?.regions || []).find(
      (r: any) =>
        selectedCell.row >= r.startRow &&
        selectedCell.row <= r.endRow &&
        selectedCell.col >= r.startCol &&
        selectedCell.col <= r.endCol
    );
    if (inRegion) {
      const colDef = inRegion.columns?.find((c: any) => c.col === selectedCell.col);
      if (colDef) {
        setBoundCellNotice(`This cell is bound to ${colDef.displayLabel || colDef.fieldId}; edit the binding in the panel.`);
        return;
      }
    }

    setBoundCellNotice(null);
  }, [selectedCell, template]);

  // ─── Fetch Template ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!id) return;
    let isMounted = true;
    setLoading(true);

    getExportTemplate(id)
      .then((tpl) => {
        if (!isMounted) return;
        setTemplate(tpl);

        // Ensure datasets array exists
        const draft = tpl.draft as any;
        if (draft && draft.kind === 'grid') {
          if (!Array.isArray(draft.datasets)) {
            draft.datasets = [];
          }
          if (draft.datasets.length > 0 && !selectedDatasetId) {
            setSelectedDatasetId(draft.datasets[0].id);
          }
        }

        // Check unsupported content on initial draft load
        const warnings = detectUnsupportedContent(tpl.draft);
        if (warnings.length > 0) {
          setUnsupportedWarnings(warnings);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        showNotification('error', err.message || 'Failed to load export template');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [id]);

  // ─── Initialize Univer Engine ──────────────────────────────────────────────
  const initUniverWithData = useCallback((data: any) => {
    if (!containerRef.current) return;

    // Binds skeleton + scroll tracking to the render unit of the given workbook, waiting for it
    // to be created if needed. Bumps univerReadyCount once bound so chart float DOMs re-sync.
    const bindRenderUnit = (injector: any, unitId: string) => {
      const renderManagerService = injector.get(IRenderManagerService);

      const attachScrollListener = (renderUnit: any) => {
        if (!renderUnit) return;
        try {
          const skeletonManager = renderUnit.with?.(SheetSkeletonManagerService);
          if (skeletonManager) {
            skeletonManagerRef.current = skeletonManager;
          }
        } catch (skelErr) {
          console.warn('Could not attach SheetSkeletonManagerService:', skelErr);
        }

        try {
          const scrollManager = renderUnit.with?.(SheetScrollManagerService);
          if (scrollManager) {
            scrollManagerRef.current = scrollManager;
            if (scrollSubRef.current) {
              scrollSubRef.current.unsubscribe();
            }
            scrollSubRef.current = scrollManager.validViewportScrollInfo$?.subscribe?.((info: any) => {
              if (info) {
                const calc = scrollManager.calcViewportScrollFromRowColOffset?.(info);
                const sX = calc?.viewportScrollX ?? info.viewportScrollX ?? info.scrollX ?? 0;
                const sY = calc?.viewportScrollY ?? info.viewportScrollY ?? info.scrollY ?? 0;
                setSheetScroll({ scrollX: Math.round(sX), scrollY: Math.round(sY) });
              }
            });
          }
        } catch (scrollErr) {
          console.warn('Could not attach SheetScrollManagerService:', scrollErr);
        }

        setUniverReadyCount((c) => c + 1);
      };

      const existingUnit = renderManagerService?.getRenderUnitById?.(unitId);
      if (existingUnit) {
        attachScrollListener(existingUnit);
      } else if (renderManagerService?.created$) {
        const createSub = renderManagerService.created$.subscribe?.((ru: any) => {
          if (ru && ru.unitId === unitId) {
            attachScrollListener(ru);
            createSub?.unsubscribe?.();
          }
        });
      }
    };

    // If Univer instance is already running, hot-swap the workbook unit cleanly without destroying UI/plugins
    if (univerRef.current) {
      try {
        const instanceService = (univerRef.current as any).__getInjector?.().get(IUniverInstanceService);
        if (instanceService) {
          if (workbookRef.current) {
            try {
              instanceService.disposeUnit(workbookRef.current.getUnitId());
            } catch (dispErr) {
              console.warn('Error disposing unit:', dispErr);
            }
          }
          const unitData = { ...data, id: `workbook_grid_${Date.now()}` };
          const newWorkbook = univerRef.current.createUnit(UniverInstanceType.UNIVER_SHEET, unitData);
          workbookRef.current = newWorkbook;
          instanceService.focusUnit(newWorkbook.getUnitId());
          setSheetScroll({ scrollX: 0, scrollY: 0 });
          setUniverReadyCount((c) => c + 1);
          try {
            bindRenderUnit((univerRef.current as any).__getInjector?.(), newWorkbook.getUnitId());
          } catch {
            // Render engine service not active
          }
          return;
        }
      } catch (err) {
        console.warn('Failed to hot-swap workbook unit, falling back to clean init:', err);
      }
    }

    if (univerRef.current) {
      try {
        univerRef.current.dispose();
      } catch (e) {
        console.warn('Error during Univer dispose:', e);
      }
      if (univerAPIRef.current) {
        univerAPIRef.current = null;
      }
      floatDomsRef.current.forEach((d) => {
        try { d.dispose?.(); } catch {}
      });
      floatDomsRef.current.clear();
      setNativeFloatDomActive(false);
      univerRef.current = null;
      workbookRef.current = null;
      commandServiceRef.current = null;
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }
    }

    try {
      const univer = new Univer({
        theme: defaultTheme,
        darkMode: resolvedTheme === 'dark',
        locale: LocaleType.EN_US,
        locales: {
          [LocaleType.EN_US]: mergeLocales(
            SheetsEnUS,
            SheetsUIEnUS,
            UIEnUS,
            FormulaEnUS,
            DocsUIEnUS,
            DesignEnUS,
            SheetsFormulaEnUS,
            SheetsFormulaUIEnUS,
            SheetsNumfmtUIEnUS,
            DrawingUIEnUS,
            SheetsDrawingUIEnUS,
            SheetsDataValidationEnUS,
            SheetsDataValidationUIEnUS,
            SheetsConditionalFormattingEnUS,
            SheetsConditionalFormattingUIEnUS
          ),
        },
        ...({ telemetry: false } as any),
      });

      univer.registerPlugin(UniverRenderEnginePlugin);
      univer.registerPlugin(UniverFormulaEnginePlugin);

      const hiddenMenuConfig = {
        'sheet.menu.insert-image': { hidden: true },
        'sheet.menu.chart': { hidden: true },
        'sheet.menu.comment': { hidden: true },
        'sheet.menu.data-validation': { hidden: true },
        'sheet.menu.pivot-table': { hidden: true },
        'sheet.menu.permission': { hidden: true },
        'sheet.menu.protect-sheet': { hidden: true },
      };

      if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
        univer.registerPlugin(UniverSheetsPlugin);
      } else {
        univer.registerPlugin(UniverUIPlugin, {
          container: containerRef.current,
          menu: hiddenMenuConfig,
          ribbonType: 'grid',
        });
        univer.registerPlugin(UniverDocsPlugin, { hasScroll: false });
        univer.registerPlugin(UniverDocsUIPlugin);
        univer.registerPlugin(UniverSheetsPlugin);
        univer.registerPlugin(UniverSheetsUIPlugin, { menu: hiddenMenuConfig });
        univer.registerPlugin(UniverSheetsNumfmtPlugin);
        univer.registerPlugin(UniverSheetsNumfmtUIPlugin);
        // FORCED: templates store placeholder results (e.g. 0) on formula cells; the default
        // WHEN_EMPTY mode would treat those as computed and show 0 until a cell is edited.
        univer.registerPlugin(UniverSheetsFormulaPlugin, {
          description: FUNCTION_LIST,
          initialFormulaComputing: CalculationMode.FORCED,
        });
        univer.registerPlugin(UniverSheetsFormulaUIPlugin);
        univer.registerPlugin(UniverDrawingPlugin);
        univer.registerPlugin(UniverDrawingUIPlugin);
        univer.registerPlugin(UniverSheetsDrawingPlugin);
        univer.registerPlugin(UniverSheetsDrawingUIPlugin);
        // Checkbox cells (and the rest of data validation, whose menu stays hidden)
        univer.registerPlugin(UniverDataValidationPlugin);
        univer.registerPlugin(UniverSheetsDataValidationPlugin);
        univer.registerPlugin(UniverSheetsDataValidationUIPlugin);
        // Highlight rules, colour scales, data bars and icon sets, drawn live and saved with the template
        univer.registerPlugin(UniverSheetsConditionalFormattingPlugin);
        univer.registerPlugin(UniverSheetsConditionalFormattingUIPlugin);
      }

      const workbook = univer.createUnit(UniverInstanceType.UNIVER_SHEET, data);
      univerRef.current = univer;
      workbookRef.current = workbook;

      if (typeof process === 'undefined' || process.env.NODE_ENV !== 'test') {
        try {
          const univerAPI = FUniver.newAPI(univer);
          univerAPIRef.current = univerAPI;
          univerAPI.registerComponent('GridChartCard', GridChartFloatDomCard);
          setUniverReadyCount((c) => c + 1);
        } catch (apiErr) {
          console.warn('Could not initialize Univer Facade API:', apiErr);
        }
      }

      const injector = (univer as any).__getInjector?.();
      if (injector) {
        try {
          const instanceService = injector.get(IUniverInstanceService);
          const unitId = workbook.getUnitId();
          instanceService?.focusUnit(unitId);
          bindRenderUnit(injector, unitId);
        } catch {
          // Render engine service not active
        }
      }

      const commandService = injector?.get(ICommandService);
      if (commandService) {
        commandServiceRef.current = commandService;
        if (typeof process === 'undefined' || process.env.NODE_ENV !== 'test') {
          for (const tab of CUSTOM_RIBBON_TABS) {
            for (const group of tab.groups) {
              for (const item of group.items) {
                commandService.registerCommand({
                  id: item.id,
                  type: CommandType.OPERATION,
                  handler: () => {
                    const action = ribbonActionsRef.current[item.action];
                    if (!action) return false;
                    action();
                    return true;
                  },
                });
              }
            }
          }
          injector?.get(IMenuManagerService).appendRootMenu(buildCustomRibbonMenu());
        }
        commandService.onCommandExecuted((cmdInfo: any, execOptions?: { onlyLocal?: boolean }) => {
          if (!cmdInfo) return;
          if (cmdInfo.type === CommandType.MUTATION) {
            // onlyLocal mutations are derived state Univer never persists (e.g. formula results from
            // the load-time recalculation); they still feed live charts but aren't user edits.
            // Edits in preview (e.g. ticking boxes on live data) are scratch changes, not template edits.
            // Only changes to the workbook count: Univer also sets up its own cell-editor document
            // (doc.mutation.rich-text-editing) as a template opens, which marked every template
            // "Unsaved Changes" before anyone touched it.
            const unitId = cmdInfo.params?.unitId;
            const onWorkbook = !unitId || unitId === workbookRef.current?.getUnitId?.();
            if (!execOptions?.onlyLocal && onWorkbook && viewModeRef.current === 'design') setHasUnsavedChanges(true);
            scheduleLiveChartRefresh();

            if (workbookRef.current) {
              const snapshot = workbookRef.current.getSnapshot();
              const activeSheetId = snapshot.sheetOrder?.[0] || Object.keys(snapshot.sheets || {})[0];
              const activeSheet = snapshot.sheets?.[activeSheetId];
              const curPos = selectedCellRef.current;
              const cell = activeSheet?.cellData?.[curPos.row]?.[curPos.col];
              if (cell?.custom?.binding) {
                const b = cell.custom.binding;
                const label = typeof b === 'object' ? b.displayLabel || b.fieldId || b.aggregateId : String(b);
                setBoundCellNotice(`This cell is bound to ${label}; edit the binding in the panel.`);
              }
            }
          }

          // Track selection range
          const params = cmdInfo.params;
          const r = params?.range || params?.selections?.[0]?.range;
          if (r) {
            const startRow = r.startRow ?? 0;
            const startCol = r.startColumn ?? 0;
            const endRow = r.endRow !== undefined ? r.endRow : startRow;
            const endCol = r.endColumn !== undefined ? r.endColumn : startCol;
            handleSelectionChange(startRow, startCol, endRow, endCol);
          }

          // Also track scroll commands directly from commandService
          if (
            cmdInfo.id === 'sheet.operation.set-scroll' ||
            cmdInfo.id === 'sheet.command.scroll-view' ||
            cmdInfo.id === 'sheet.command.set-scroll-relative'
          ) {
            const scrollManager = scrollManagerRef.current;
            if (scrollManager) {
              try {
                const cur = scrollManager.getCurrentScrollState?.();
                if (cur) {
                  const calc = scrollManager.calcViewportScrollFromRowColOffset?.(cur);
                  if (calc) {
                    setSheetScroll({
                      scrollX: Math.round(calc.viewportScrollX),
                      scrollY: Math.round(calc.viewportScrollY),
                    });
                  }
                }
              } catch {
                // Ignore
              }
            } else if (cmdInfo.params) {
              const p = cmdInfo.params;
              if (typeof p.sheetViewStartColumn === 'number' || typeof p.sheetViewStartRow === 'number') {
                const approxX = (p.sheetViewStartColumn ?? 0) * 75 + (p.offsetX ?? 0);
                const approxY = (p.sheetViewStartRow ?? 0) * 24 + (p.offsetY ?? 0);
                setSheetScroll({ scrollX: Math.round(approxX), scrollY: Math.round(approxY) });
              }
            }
          }
        });
      }
    } catch (err) {
      console.error('Failed to initialize Univer:', err);
    }
  }, [handleSelectionChange, resolvedTheme, scheduleLiveChartRefresh]);

  useEffect(() => {
    if (!univerRef.current) return;
    const injector = (univerRef.current as any).__getInjector?.();
    injector?.get(ThemeService).setDarkMode(resolvedTheme === 'dark');
  }, [resolvedTheme]);

  const templateId = template?.id;
  useEffect(() => {
    if (!templateId || !template?.draft || template.draft.kind !== 'grid') return;

    if (!univerRef.current) {
      const draftDef = template.draft as GridExportTemplateDefinition;
      const univerData = gridTemplateToUniver(draftDef, { designView: true });
      initUniverWithData(univerData);
    }
  }, [templateId, template?.draft, initUniverWithData]);

  // Monitor container and canvas dimensions for precise overlay boundary clipping
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateBounds = () => {
      const canvas = container.querySelector('canvas');
      const containerRect = container.getBoundingClientRect();
      const canvasRect = canvas ? canvas.getBoundingClientRect() : null;

      const skeleton = skeletonManagerRef.current?.getCurrentSkeleton?.();
      const rowHeaderWidth = skeleton?.rowHeaderWidth ?? 48;
      const columnHeaderHeight = skeleton?.columnHeaderHeight ?? 24;

      const canvasLeft = canvasRect ? canvasRect.left - containerRect.left : 0;
      const canvasTop = canvasRect ? canvasRect.top - containerRect.top : 28;
      const canvasWidth = canvasRect ? canvasRect.width : containerRect.width;
      const canvasHeight = canvasRect ? canvasRect.height : containerRect.height;

      const gridLeft = Math.round(canvasLeft + rowHeaderWidth);
      const gridTop = Math.round(canvasTop + columnHeaderHeight);
      const gridWidth = Math.max(0, Math.round(canvasWidth - rowHeaderWidth - 14));
      const gridHeight = Math.max(0, Math.round(canvasHeight - columnHeaderHeight - 14));

      setGridBounds({ gridLeft, gridTop, gridWidth, gridHeight });
    };

    updateBounds();
    let observer: any = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        updateBounds();
      });
      observer.observe(container);
    }

    let rafId: number | null = null;
    const handleScrollOrWheel = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const scrollManager = scrollManagerRef.current;
        if (scrollManager) {
          try {
            const cur = scrollManager.getCurrentScrollState?.();
            if (cur) {
              const calc = scrollManager.calcViewportScrollFromRowColOffset?.(cur);
              if (calc) {
                setSheetScroll({
                  scrollX: Math.round(calc.viewportScrollX),
                  scrollY: Math.round(calc.viewportScrollY),
                });
              }
            }
          } catch {
            // Ignore
          }
        }
      });
    };

    container.addEventListener('wheel', handleScrollOrWheel, { passive: true });
    container.addEventListener('scroll', handleScrollOrWheel, { passive: true });

    return () => {
      if (observer) observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      container.removeEventListener('wheel', handleScrollOrWheel);
      container.removeEventListener('scroll', handleScrollOrWheel);
    };
  }, [loading]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (scrollSubRef.current) {
        try {
          scrollSubRef.current.unsubscribe();
        } catch {
          // ignore
        }
        scrollSubRef.current = null;
      }
      scrollManagerRef.current = null;
      skeletonManagerRef.current = null;
      if (univerRef.current) {
        try {
          univerRef.current.dispose();
        } catch {
          // ignore
        }
        univerRef.current = null;
        workbookRef.current = null;
        commandServiceRef.current = null;
      }
    };
  }, []);

  /** Current data-validation rules per sheet, or undefined when the plugin isn't running (tests). */
  const readLiveValidationRules = (snapshot: any): Record<string, any[]> | undefined => {
    try {
      const injector = (univerRef.current as any)?.__getInjector?.();
      const model = injector?.get(SheetDataValidationModel);
      if (!model || !workbookRef.current) return undefined;
      const unitId = workbookRef.current.getUnitId();
      const rules: Record<string, any[]> = {};
      for (const sheetId of snapshot.sheetOrder || Object.keys(snapshot.sheets || {})) {
        rules[sheetId] = model.getRules(unitId, sheetId);
      }
      return rules;
    } catch {
      return undefined;
    }
  };

  /** Current conditional-formatting rules per sheet, or undefined when the plugin isn't running (tests). */
  const readLiveConditionalRules = (snapshot: any): Record<string, any[]> | undefined => {
    try {
      const injector = (univerRef.current as any)?.__getInjector?.();
      const model = injector?.get(ConditionalFormattingRuleModel);
      if (!model || !workbookRef.current) return undefined;
      const unitId = workbookRef.current.getUnitId();
      const rules: Record<string, any[]> = {};
      for (const sheetId of snapshot.sheetOrder || Object.keys(snapshot.sheets || {})) {
        rules[sheetId] = model.getSubunitRules(unitId, sheetId) || [];
      }
      return rules;
    } catch {
      return undefined;
    }
  };

  // ─── Extract & Validate Grid Draft ─────────────────────────────────────────
  const extractAndValidateGridDraft = (): {
    draft: GridExportTemplateDefinition | null;
    errors: string[];
  } => {
    let gridDraft: GridExportTemplateDefinition;
    // In preview the sheet shows hydrated live data (expanded regions, moved rows); it must never
    // be read back as the template, or saving would store that data with unshifted chart ranges.
    if (workbookRef.current && viewModeRef.current === 'design') {
      const snapshot = workbookRef.current.getSnapshot();
      const unsupported = detectUnsupportedContent(snapshot);
      if (unsupported.length > 0) {
        setUnsupportedWarnings(unsupported);
      }
      gridDraft = univerToGridTemplate(snapshot, readLiveValidationRules(snapshot), readLiveConditionalRules(snapshot));
    } else if (template?.draft?.kind === 'grid') {
      gridDraft = template.draft as GridExportTemplateDefinition;
    } else {
      return { draft: null, errors: ['Spreadsheet editor is not initialized'] };
    }

    // Preserve template-level schemaVersion, datasets, parameters, and charts
    gridDraft.schemaVersion = (template?.draft as any)?.schemaVersion || 3;
    gridDraft.datasets = (template?.draft as any)?.datasets || [];
    gridDraft.parameters = (template?.draft as any)?.parameters || [];
    gridDraft.charts = (template?.draft as any)?.charts || gridDraft.charts || [];
    gridDraft.filenameExpression = (template?.draft as any)?.filenameExpression ?? gridDraft.filenameExpression ?? '';

    // 1. Check Caps
    const capsCheck = validateGridCaps(gridDraft);
    if (!capsCheck.valid) {
      return { draft: null, errors: capsCheck.errors };
    }

    // 2. Check Formulas
    const formulaCheck = validateGridFormulas(gridDraft);
    if (!formulaCheck.valid) {
      return { draft: null, errors: formulaCheck.errors };
    }

    // 3. Validate datasets against metadata entities
    if (metadata?.entities && metadata.entities.length > 0) {
      const entityMap = new Map<string, any>(metadata.entities.map((e: any) => [e.id, e]));
      const datasetIds = new Set((gridDraft.datasets || []).map((d) => d.id));

      for (const ds of gridDraft.datasets || []) {
        if (!entityMap.has(ds.source.baseEntityId)) {
          return {
            draft: null,
            errors: [`Dataset '${ds.name}' references unknown entity '${ds.source.baseEntityId}'`],
          };
        }

        // Validate joins
        for (const j of ds.source.joins || []) {
          if (j.targetEntityId && !entityMap.has(j.targetEntityId)) {
            return {
              draft: null,
              errors: [`Join in dataset '${ds.name}' references unknown entity '${j.targetEntityId}'`],
            };
          }
        }
      }

      // 4. Validate cell and region bindings
      for (const sheet of gridDraft.sheets) {
        for (const [coord, cDef] of Object.entries(sheet.cells)) {
          if (cDef.binding && typeof cDef.binding === 'object') {
            const { datasetId, entityId, fieldId } = cDef.binding;
            if (datasetId) {
              if (!datasetIds.has(datasetId)) {
                return {
                  draft: null,
                  errors: [`Binding references unknown dataset '${datasetId}' at cell ${coord}`],
                };
              }
              const ds = (gridDraft.datasets || []).find((d) => d.id === datasetId);
              if (ds && fieldId && !datasetRowKeys(ds).has(fieldId)) {
                return {
                  draft: null,
                  errors: [`Binding references unknown field '${fieldId}' in dataset '${ds.name}' at cell ${coord}`],
                };
              }
            }
            if (entityId) {
              const ent = entityMap.get(entityId);
              if (!ent) {
                return {
                  draft: null,
                  errors: [`Binding references unknown entity '${entityId}' at cell ${coord}`],
                };
              }
              const entFields = ent.fields || ent.columns || [];
              if (fieldId && entFields.length > 0 && !entFields.some((f: any) => f.id === fieldId || f.name === fieldId)) {
                return {
                  draft: null,
                  errors: [`Binding references unknown field '${fieldId}' in entity '${ent.name || entityId}' at cell ${coord}`],
                };
              }
            }
          }
        }

        for (const reg of sheet.regions || []) {
          if (reg.datasetId) {
            if (!datasetIds.has(reg.datasetId)) {
              return {
                draft: null,
                errors: [`Region '${reg.id}' references unknown dataset '${reg.datasetId}'`],
              };
            }
            const ds = (gridDraft.datasets || []).find((d) => d.id === reg.datasetId);
            if (ds && reg.columns) {
              for (const col of reg.columns) {
                if (col.fieldId && !datasetRowKeys(ds).has(col.fieldId)) {
                  return {
                    draft: null,
                    errors: [`Region '${reg.id}' references unknown field '${col.fieldId}' in dataset '${ds.name}'`],
                  };
                }
              }
            }
          } else if (reg.entityId) {
            const ent = entityMap.get(reg.entityId);
            if (!ent) {
              return {
                draft: null,
                errors: [`Region '${reg.id}' references unknown entity '${reg.entityId}'`],
              };
            }
            const entFields = ent.fields || ent.columns || [];
            if (reg.columns && entFields.length > 0) {
              for (const col of reg.columns) {
                if (col.fieldId && !entFields.some((f: any) => f.id === col.fieldId || f.name === col.fieldId)) {
                  return {
                    draft: null,
                    errors: [`Region '${reg.id}' references unknown field '${col.fieldId}' in entity '${ent.name || reg.entityId}'`],
                  };
                }
              }
            }
          }
        }
      }
    }

    return { draft: gridDraft, errors: [] };
  };

  // ─── Save Draft ────────────────────────────────────────────────────────────
  const handleSaveDraft = async () => {
    if (!id || !template) return;
    const { draft, errors } = extractAndValidateGridDraft();
    if (errors.length > 0 || !draft) {
      showNotification('error', errors.join('; '));
      return;
    }

    setSaving(true);
    try {
      const updated = await updateExportTemplate(id, {
        name: template.name,
        draft,
      });
      setTemplate(updated);
      setHasUnsavedChanges(false);
      showNotification('success', 'Draft saved successfully');
    } catch (err: any) {
      showNotification('error', err.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  // ─── Publish ───────────────────────────────────────────────────────────────
  const handlePublish = async () => {
    if (!id || !template) return;
    const { draft, errors } = extractAndValidateGridDraft();
    if (errors.length > 0 || !draft) {
      showNotification('error', errors.join('; '));
      return;
    }

    setPublishing(true);
    try {
      if (hasUnsavedChanges) {
        await updateExportTemplate(id, { name: template.name, draft });
      }
      const updated = await publishExportTemplate(id);
      setTemplate(updated);
      setHasUnsavedChanges(false);
      showNotification('success', 'Published grid template successfully');
    } catch (err: any) {
      showNotification('error', err.message || 'Failed to publish template');
    } finally {
      setPublishing(false);
    }
  };

  // ─── Download Preview XLSX ─────────────────────────────────────────────────
  const handleDownloadPreview = async () => {
    if (!id || !template) return;
    setPreviewing(true);
    try {
      if (hasUnsavedChanges) {
        const { draft, errors } = extractAndValidateGridDraft();
        if (errors.length > 0 || !draft) {
          showNotification('error', errors.join('; '));
          setPreviewing(false);
          return;
        }
        await updateExportTemplate(id, { name: template.name, draft });
        setHasUnsavedChanges(false);
      }

      const blob = await downloadExportTemplateRenderPreview(id, viewMode === 'preview');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${template.name.toLowerCase().replace(/\s+/g, '_')}_preview.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      showNotification('success', 'Downloaded preview XLSX');
    } catch (err: any) {
      showNotification('error', err.message || 'Failed to generate preview XLSX');
    } finally {
      setPreviewing(false);
    }
  };

  /** Replaces the draft with a starting layout (built-in, shared or copied from another export) */
  const applyLayout = (layout: GridExportTemplateDefinition, name: string, missingFields: string[] = []) => {
    const univerData = gridTemplateToUniver(layout, { designView: viewMode === 'design' });
    initUniverWithData(univerData);
    setTemplate((prev) => (prev ? { ...prev, draft: layout } : prev));
    if (layout.datasets && layout.datasets.length > 0) {
      setSelectedDatasetId(layout.datasets[0].id);
    }
    setHasUnsavedChanges(true);
    setShowStarterTemplates(false);
    if (missingFields.length) showNotification('error', `Applied ${name}. Not in your entity: ${missingFields.join(', ')}`);
    else showNotification('success', `Applied ${name} template`);
  };

  /** The entity this template exports; starters build on its fields */
  const starterEntity = template
    ? metadata?.entities?.find((e: any) => e.id === template.entityId) || { id: template.entityId, name: template.name || 'Entity' }
    : null;

  const handleApplyStarterTemplate = (kind: GridStarterTemplateId) => {
    if (!template || !starterEntity) return;
    const targetEntity = starterEntity;
    const starterName = GRID_STARTER_TEMPLATES.find((starter) => starter.id === kind)?.name || 'Starter';
    applyLayout(buildGridStarterTemplate(targetEntity, kind), starterName);
  };

  // ─── Toggle View Mode ──────────────────────────────────────────────────────
  const handleToggleViewMode = async (mode: 'design' | 'preview') => {
    if (mode === viewMode || !id || !template) return;

    if (mode === 'preview') {
      if (hasUnsavedChanges) {
        const { draft, errors } = extractAndValidateGridDraft();
        if (errors.length > 0 || !draft) {
          showNotification('error', `Cannot preview with unsaved errors: ${errors.join('; ')}`);
          return;
        }
        try {
          await updateExportTemplate(id, { name: template.name, draft });
          // Keep the in-memory draft current: returning to design reloads from it
          setTemplate((prev) => (prev ? { ...prev, draft } : prev));
          setHasUnsavedChanges(false);
        } catch (e: any) {
          showNotification('error', `Failed to save draft: ${e.message}`);
          return;
        }
      }

      setLoadingPreviewData(true);
      try {
        const res = await fetchExportTemplatePreviewData(id);
        if (res.draft) {
          const univerData = gridTemplateToUniver(res.draft, { designView: false });
          // Draw the server's hydrated charts with the hydrated cells; the design charts point at
          // template rows, which move when repeating regions expand
          setPreviewCharts(((res.draft as any).charts as GridChartDefinition[]) || []);
          viewModeRef.current = 'preview';
          initUniverWithData(univerData);
          setViewMode('preview');
          showNotification('success', 'Previewing with live tenant data (first 50 rows)');
          // Dataset charts get their real values too (read-only dataset previews)
          void loadDatasetChartData(((res.draft as any).charts as GridChartDefinition[]) || [], (res.draft as any).datasets || [], (ds) => fetchDatasetPreview(id, ds)).then((data) => {
            if (viewModeRef.current !== 'preview') return;
            datasetChartDataRef.current = data;
            scheduleLiveChartRefresh();
          });
        }
      } catch (err: any) {
        showNotification('error', err.message || 'Failed to fetch preview data');
      } finally {
        setLoadingPreviewData(false);
      }
    } else {
      viewModeRef.current = 'design';
      datasetChartDataRef.current = new Map();
      setViewMode('design');
      setPreviewCharts(null);
      // Scratch edits made on preview data are discarded with it
      setHasUnsavedChanges(false);
      const draftDef = (template.draft || {}) as GridExportTemplateDefinition;
      const univerData = gridTemplateToUniver(draftDef, { designView: true });
      initUniverWithData(univerData);
    }
  };

  ribbonActionsRef.current = {
    starterTemplates: () => {
      if (viewMode === 'design' && template) setShowStarterTemplates(true);
    },
    datasets: () => setSidePanelTab('datasets'),
    fields: () => setSidePanelTab('fields'),
    regions: () => setSidePanelTab('regions'),
    previewData: () => { void handleToggleViewMode('preview'); },
    designView: () => { void handleToggleViewMode('design'); },
    validate: () => {
      const { errors } = extractAndValidateGridDraft();
      if (errors.length > 0) {
        showNotification('error', errors.join('; '));
      } else {
        showNotification('success', 'Template validation passed');
      }
    },
    saveDraft: () => { void handleSaveDraft(); },
    charts: () => {
      setEditingChart(null);
      setShowChartEditor(true);
    },
    checkboxes: () => handleInsertCheckboxes(),
    downloadPreview: () => { void handleDownloadPreview(); },
    publish: () => { void handlePublish(); },
  };

  // ─── Inspect Selected Cell & Datasets ──────────────────────────────────────
  const currentDatasets: GridDatasetDefinition[] =
    template?.draft?.kind === 'grid' ? (template.draft as any).datasets || [] : [];
  const currentParameters: GridParameterDefinition[] =
    template?.draft?.kind === 'grid' ? (template.draft as any).parameters || [] : [];
  const currentCharts: GridChartDefinition[] =
    (template?.draft?.kind === 'grid' ? (template.draft as any).charts : undefined) || NO_CHARTS;
  // What the sheet draws: the hydrated charts in preview, the template's charts in design.
  // Editing (charts panel) always works on currentCharts.
  const displayCharts: GridChartDefinition[] =
    viewMode === 'preview' && previewCharts ? previewCharts : currentCharts;
  const activeSheetId =
    (template?.draft?.kind === 'grid' ? (template.draft as any).sheets?.[0]?.id : undefined) ||
    'sheet_0';

  const currentDataset =
    currentDatasets.find((d) => d.id === selectedDatasetId) || currentDatasets[0] || null;

  // ─── Chart Manipulation Actions ────────────────────────────────────────────
  const updateChartsInDraft = (newCharts: GridChartDefinition[]) => {
    if (!template) return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    (draft as any).charts = newCharts;
    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    setHasUnsavedChanges(true);
  };

  const handleSaveChart = (chart: GridChartDefinition) => {
    const existingIdx = currentCharts.findIndex((c) => c.id === chart.id);
    let updated: GridChartDefinition[];
    if (existingIdx >= 0) {
      updated = [...currentCharts];
      updated[existingIdx] = chart;
    } else {
      updated = [...currentCharts, chart];
    }
    updateChartsInDraft(updated);
    showNotification('success', `Chart '${chart.title}' saved`);
  };

  const handleDeleteChart = (chartId: string) => {
    const updated = currentCharts.filter((c) => c.id !== chartId);
    updateChartsInDraft(updated);
    showNotification('success', 'Chart removed');
  };
  // Float DOM cards call through this ref so the sync effect below doesn't depend on a function
  // that changes every render (that remounted every chart on each scroll or cell click).
  const handleDeleteChartRef = useRef(handleDeleteChart);
  handleDeleteChartRef.current = handleDeleteChart;

  // ─── Native Univer Float DOM Chart Synchronization ────────────────────────
  useEffect(() => {
    if (!univerAPIRef.current) {
      setNativeFloatDomActive(false);
      return;
    }

    let fWorkbook: any = null;
    try {
      fWorkbook = univerAPIRef.current.getActiveWorkbook();
    } catch {
      // Workbook not yet active
    }
    if (!fWorkbook) {
      setNativeFloatDomActive(false);
      return;
    }

    const fWorksheet = (activeSheetId ? fWorkbook.getSheetBySheetId(activeSheetId) : null) ?? fWorkbook.getActiveSheet();
    if (!fWorksheet || typeof (fWorksheet as any).addFloatDomToRange !== 'function') {
      setNativeFloatDomActive(false);
      return;
    }

    // Clean up previously registered float doms
    floatDomsRef.current.forEach((disposable) => {
      try {
        disposable.dispose?.();
      } catch (err) {
        console.warn('Error disposing float dom:', err);
      }
    });
    floatDomsRef.current.clear();

    const sheetCharts = displayCharts.filter((c) => !c.anchor.sheetId || c.anchor.sheetId === activeSheetId);
    let anyMounted = false;

    for (const chart of sheetCharts) {
      try {
        const startRow = chart.anchor.startRow;
        const startCol = chart.anchor.startCol;
        const rowCount = Math.max(1, chart.anchor.endRow - chart.anchor.startRow + 1);
        const colCount = Math.max(1, chart.anchor.endCol - chart.anchor.startCol + 1);
        const range = fWorksheet.getRange(startRow, startCol, rowCount, colCount);

        // Empty anchor (not undefined): Univer only positions the card at the range start when an
        // anchor object is passed, and with no width/height it uses the range's real pixel size.
        // A columns×75 / rows×24 estimate overflowed sheets with narrow or tall cells.
        const domLayout = {};

        const res = fWorksheet.addFloatDomToRange(
          range,
          {
            componentKey: 'GridChartCard',
            data: {
              chart,
              viewMode,
              onEditChart: (c: GridChartDefinition) => {
                setEditingChart(c);
                setShowChartEditor(true);
              },
              onDeleteChart: (chartId: string) => handleDeleteChartRef.current(chartId),
              themeTokens: undefined,
              dataStore: chartDataStoreRef.current,
            },
            allowTransform: false,
          },
          domLayout,
          `chart_${chart.id}`
        );

        if (res) {
          floatDomsRef.current.set(chart.id, res);
          try {
            const canvasFloatDomService = (univerRef.current as any)?.__getInjector?.()?.get(CanvasFloatDomService);
            canvasFloatDomService?.updateFloatDom?.(res.id, { preserveOnFocusChange: true });
          } catch (updateErr) {
            console.warn('Could not set preserveOnFocusChange on float DOM:', updateErr);
          }
          anyMounted = true;
        }
      } catch (err) {
        console.error('Failed to add float dom for chart:', chart.id, err);
      }
    }

    setNativeFloatDomActive(anyMounted);

    return () => {
      floatDomsRef.current.forEach((disposable) => {
        try {
          disposable.dispose?.();
        } catch (err) {
          console.warn('Error disposing float dom:', err);
        }
      });
      floatDomsRef.current.clear();
      setNativeFloatDomActive(false);
    };
  }, [univerReadyCount, displayCharts, activeSheetId, viewMode]);

  const handleSheetCellReader = (sheetId: string, rangeA1: string): (string | number | null)[] => {
    if (!workbookRef.current) return [];
    try {
      const snapshot = workbookRef.current.getSnapshot();
      const targetSheet = snapshot.sheets?.[sheetId] || Object.values(snapshot.sheets || {})[0];
      if (!targetSheet?.cellData) return [];

      const m = rangeA1.trim().toUpperCase().match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
      if (!m) return [];

      const colToNum = (c: string) => {
        let n = 0;
        for (let i = 0; i < c.length; i++) n = n * 26 + (c.charCodeAt(i) - 64);
        return n - 1;
      };

      const startCol = colToNum(m[1]);
      const startRow = parseInt(m[2], 10) - 1;
      const endCol = m[3] ? colToNum(m[3]) : startCol;
      const endRow = m[4] ? parseInt(m[4], 10) - 1 : startRow;

      const results: (string | number | null)[] = [];
      for (let r = startRow; r <= endRow; r++) {
        for (let c = startCol; c <= endCol; c++) {
          const cell = targetSheet.cellData?.[r]?.[c];
          const val = cell?.v ?? cell?.value ?? null;
          results.push(val);
        }
      }
      return results;
    } catch {
      return [];
    }
  };

  // Recompute range-chart data from the live sheet (cell values include formula results), so
  // charts follow edits and checkbox clicks the same way the exported native Excel charts do.
  refreshLiveChartDataRef.current = () => {
    const next = new Map<string, ChartRenderData>(datasetChartDataRef.current);
    for (const chart of displayCharts) {
      if (chart.source.kind !== 'range') continue;
      const { sheetId, categoryRange, series } = chart.source;
      const categories = categoryRange
        ? handleSheetCellReader(sheetId, categoryRange).map((v) => (v === null || v === undefined ? '' : String(v)))
        : [];
      const seriesData = series.map((s) => ({
        name: s.name,
        color: s.color,
        type: s.type,
        data: handleSheetCellReader(sheetId, s.range).map((v) => {
          const n = Number(v);
          return Number.isFinite(n) ? n : 0;
        }),
      }));
      const pointCount = Math.max(0, ...seriesData.map((s) => s.data.length));
      const data: ChartRenderData = {
        categories: categories.length > 0 ? categories : Array.from({ length: pointCount }, (_, i) => String(i + 1)),
        series: seriesData,
      };
      // Keep the previous object when values are unchanged so only charts whose cells changed re-render
      const previous = chartDataStoreRef.current.get(chart.id);
      next.set(chart.id, previous && JSON.stringify(previous) === JSON.stringify(data) ? previous : data);
    }
    const store = chartDataStoreRef.current;
    if (![...next].every(([id, data]) => store.get(id) === data)) store.set(next);
  };

  useEffect(() => {
    scheduleLiveChartRefresh();
  }, [univerReadyCount, displayCharts, scheduleLiveChartRefresh]);

  // Ribbon: turn the selected range into checkbox cells (1 = checked, 0 = unchecked)
  const handleInsertCheckboxes = () => {
    const commandService = commandServiceRef.current;
    const workbook = workbookRef.current;
    if (!commandService || !workbook || viewMode !== 'design') return;
    const sheetId = workbook.getActiveSheet?.()?.getSheetId?.() || activeSheetId;
    const range = {
      startRow: selectedRange.startRow,
      endRow: selectedRange.endRow,
      startColumn: selectedRange.startCol,
      endColumn: selectedRange.endCol,
    };
    void commandService.executeCommand(AddSheetDataValidationCommand.id, {
      unitId: workbook.getUnitId(),
      subUnitId: sheetId,
      rule: {
        uid: `dv_checkbox_${Date.now()}`,
        type: 'checkbox',
        ranges: [range],
        formula1: 1,
        formula2: 0,
        showErrorMessage: false,
      },
    });
    const rowCount = range.endRow - range.startRow + 1;
    const colCount = range.endColumn - range.startColumn + 1;
    showNotification('success', `Added ${rowCount * colCount} checkbox cell${rowCount * colCount === 1 ? '' : 's'} (checked = 1, unchecked = 0)`);
  };

  // ─── Dataset Manipulation Actions ──────────────────────────────────────────
  const updateDatasetsInDraft = (newDatasets: GridDatasetDefinition[]) => {
    if (!template) return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    (draft as any).datasets = newDatasets;
    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    setHasUnsavedChanges(true);
  };

  const updateParametersInDraft = (newParams: GridParameterDefinition[]) => {
    if (!template) return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    (draft as any).parameters = newParams;
    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    setHasUnsavedChanges(true);
  };

  const handleCreateDataset = () => {
    const defaultBase = metadata?.entities?.[0]?.id || template?.entityId || 'entity_1';
    const newDs: GridDatasetDefinition = {
      id: `ds_${Date.now()}`,
      name: `Dataset ${currentDatasets.length + 1}`,
      source: {
        baseEntityId: defaultBase,
        joins: [],
      },
      fields: [],
      filters: [],
      sort: [],
      groupBy: [],
      aggregates: [],
      having: [],
    };
    const nextList = [...currentDatasets, newDs];
    updateDatasetsInDraft(nextList);
    setSelectedDatasetId(newDs.id);
    showNotification('success', `Created ${newDs.name}`);
  };

  const handleDeleteDataset = (dsId: string) => {
    const nextList = currentDatasets.filter((d) => d.id !== dsId);
    updateDatasetsInDraft(nextList);
    if (selectedDatasetId === dsId) {
      setSelectedDatasetId(nextList[0]?.id || '');
    }
    showNotification('success', 'Deleted dataset');
  };

  const handleUpdateCurrentDataset = (updater: (ds: GridDatasetDefinition) => GridDatasetDefinition) => {
    if (!currentDataset) return;
    const updated = updater({ ...currentDataset });
    const nextList = currentDatasets.map((d) => (d.id === currentDataset.id ? updated : d));
    updateDatasetsInDraft(nextList);
  };

  // Add join along reference field
  const handleAddJoinFromRefField = (refFieldId: string) => {
    if (!currentDataset) return;
    if ((currentDataset.source.joins || []).length >= 4) {
      showNotification('error', 'Maximum 4 joins allowed per dataset');
      return;
    }

    // Find the entity and field definition
    const baseEnt = metadata?.entities?.find((e: any) => e.id === currentDataset.source.baseEntityId);
    const refField = baseEnt?.fields?.find((f: any) => f.id === refFieldId);
    if (!refField || refField.type !== 'reference' || !refField.config?.targetEntityId) {
      showNotification('error', 'Selected field is not a valid reference field');
      return;
    }

    const newJoin: GridDatasetJoin = {
      id: `join_${Date.now()}`,
      name: refField.name,
      referenceFieldId: refField.id,
      targetEntityId: refField.config.targetEntityId,
      joinType: 'left',
    };

    handleUpdateCurrentDataset((ds) => ({
      ...ds,
      source: {
        ...ds.source,
        joins: [...(ds.source.joins || []), newJoin],
      },
    }));
    showNotification('success', `Added join along ${refField.label || refField.name}`);
  };

  const handleAddComputedColumn = () => {
    if (!newComputedName.trim() || !newComputedExpr.trim() || !currentDataset) return;
    const newField: GridDatasetField = {
      id: `calc_${Date.now()}`,
      name: newComputedName.trim(),
      fieldPath: newComputedName.trim(),
      expression: newComputedExpr.trim(),
    };
    handleUpdateCurrentDataset((ds) => ({
      ...ds,
      fields: [...(ds.fields || []), newField],
    }));
    setNewComputedName('');
    setNewComputedExpr('');
    showNotification('success', `Added computed column ${newField.name}`);
  };

  const handleAddAggregate = () => {
    if (!newAggName.trim() || !currentDataset) return;
    const newAgg: GridDatasetAggregate = {
      id: `agg_${Date.now()}`,
      name: newAggName.trim(),
      fn: newAggFn,
      fieldPath: newAggField.trim() || undefined,
    };
    handleUpdateCurrentDataset((ds) => ({
      ...ds,
      aggregates: [...(ds.aggregates || []), newAgg],
    }));
    setNewAggName('');
    showNotification('success', `Added aggregate ${newAgg.name}`);
  };

  const handleAddParameter = () => {
    if (!newParamName.trim()) return;
    const newParam: GridParameterDefinition = {
      id: `param_${Date.now()}`,
      name: newParamName.trim(),
      label: newParamName.trim(),
      type: newParamType as any,
      required: newParamRequired,
    };
    updateParametersInDraft([...currentParameters, newParam]);
    setNewParamName('');
    showNotification('success', `Added parameter ${newParam.name}`);
  };

  // Preview dataset 50 rows
  const handlePreviewDataset = async () => {
    if (!id || !currentDataset) return;
    setPreviewLoading(true);
    setPreviewRows(null);
    try {
      const res = await fetchDatasetPreview(id, currentDataset);
      setPreviewRows(res.rows || []);
      showNotification('success', `Loaded ${res.rows?.length || 0} rows preview`);
    } catch (err: any) {
      showNotification('error', err.message || 'Failed to preview dataset');
    } finally {
      setPreviewLoading(false);
    }
  };

  // ─── Cell Binding Actions ──────────────────────────────────────────────────
  const handleBindCellToDatasetField = (datasetId: string, fieldId: string, label: string) => {
    if (viewMode === 'preview') return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    const sheet = draft.sheets[0];
    const coord = `${selectedCell.row}:${selectedCell.col}`;

    sheet.cells[coord] = {
      ...(sheet.cells[coord] || {}),
      value: `{{ ${label} }}`,
      binding: {
        datasetId,
        fieldId,
        displayLabel: label,
      },
    };

    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    if (workbookRef.current) {
      const univerData = gridTemplateToUniver(draft, { designView: true });
      initUniverWithData(univerData);
    }
    setHasUnsavedChanges(true);
    showNotification('success', `Bound cell (${selectedCell.row + 1}, ${selectedCell.col + 1}) to ${label}`);
  };

  const handleBindCellToAggregate = (datasetId: string, aggregateId: string, label: string) => {
    if (viewMode === 'preview') return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    const sheet = draft.sheets[0];
    const coord = `${selectedCell.row}:${selectedCell.col}`;

    sheet.cells[coord] = {
      ...(sheet.cells[coord] || {}),
      value: `{{ KPI: ${label} }}`,
      binding: {
        datasetId,
        aggregateId,
        displayLabel: label,
      },
    };

    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    if (workbookRef.current) {
      const univerData = gridTemplateToUniver(draft, { designView: true });
      initUniverWithData(univerData);
    }
    setHasUnsavedChanges(true);
    showNotification('success', `Bound KPI cell (${selectedCell.row + 1}, ${selectedCell.col + 1}) to ${label}`);
  };

  const handleBindCellToParameter = (paramId: string, label: string) => {
    if (viewMode === 'preview') return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    const sheet = draft.sheets[0];
    const coord = `${selectedCell.row}:${selectedCell.col}`;

    sheet.cells[coord] = {
      ...(sheet.cells[coord] || {}),
      value: `{{ Param: ${label} }}`,
      binding: {
        parameterId: paramId,
        displayLabel: label,
      },
    };

    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    if (workbookRef.current) {
      const univerData = gridTemplateToUniver(draft, { designView: true });
      initUniverWithData(univerData);
    }
    setHasUnsavedChanges(true);
    showNotification('success', `Bound cell (${selectedCell.row + 1}, ${selectedCell.col + 1}) to parameter ${label}`);
  };

  const handleUnbindCell = () => {
    if (viewMode === 'preview') return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    const sheet = draft.sheets[0];
    const coord = `${selectedCell.row}:${selectedCell.col}`;
    if (sheet.cells[coord]) {
      delete (sheet.cells[coord] as any).binding;
      sheet.cells[coord].value = '';
    }

    setTemplate((prev) => (prev ? { ...prev, draft } : prev));
    if (workbookRef.current) {
      const univerData = gridTemplateToUniver(draft, { designView: true });
      initUniverWithData(univerData);
    }
    setHasUnsavedChanges(true);
    setBoundCellNotice(null);
    showNotification('success', `Unbound cell (${selectedCell.row + 1}, ${selectedCell.col + 1})`);
  };

  const handleAddColumnToRegion = (fieldId: string, label: string, regionId: string) => {
    if (!workbookRef.current || viewMode === 'preview') return;
    const { draft } = extractAndValidateGridDraft();
    if (!draft) return;

    const sheet = draft.sheets[0];
    const region = (sheet.regions || []).find((r) => r.id === regionId);
    if (!region) return;

    const nextCol =
      region.columns.length > 0 ? Math.max(...region.columns.map((c) => c.col)) + 1 : region.startCol;

    region.columns.push({
      col: nextCol,
      fieldId,
      displayLabel: label,
    });
    if (nextCol > region.endCol) {
      region.endCol = nextCol;
    }

    const univerData = gridTemplateToUniver(draft, { designView: true });
    initUniverWithData(univerData);
    setHasUnsavedChanges(true);
    showNotification('success', `Added column ${label} to region ${region.id}`);
  };

  const handleSelectRegion = (reg: GridRegionDefinition) => {
    setSelectedCell({ row: reg.startRow, col: reg.startCol });
    showNotification('success', `Selected region ${reg.displayLabel || reg.id}`);
    const activeSheet = template?.draft?.sheets?.[0];
    if (activeSheet) {
      const coordKey = `${reg.startRow}:${reg.startCol}`;
      const cell = activeSheet.cells?.[coordKey];
      if (cell?.binding) {
        const label =
          (typeof cell.binding === 'object'
            ? cell.binding.displayLabel || cell.binding.fieldId
            : String(cell.binding)) || 'Field';
        setBoundCellNotice(`This cell is bound to ${label}; edit the binding in the panel.`);
      }
    }
  };

  // Inspect currently selected cell binding
  const draftCoord = `${selectedCell.row}:${selectedCell.col}`;
  const draftCell = template?.draft?.kind === 'grid' ? template.draft.sheets?.[0]?.cells?.[draftCoord] : null;
  const activeBinding = draftCell?.binding;
  const selectedColumnLabel = (() => {
    let column = selectedCell.col + 1;
    let label = '';
    while (column > 0) {
      const remainder = (column - 1) % 26;
      label = String.fromCharCode(65 + remainder) + label;
      column = Math.floor((column - 1) / 26);
    }
    return label;
  })();
  const bindingLabel = boundCellNotice
    ?.replace(/^This cell is bound to /, '')
    .replace(/; edit the binding in the panel\.$/, '');
  const activeRegions: GridRegionDefinition[] =
    template?.draft?.kind === 'grid' ? template.draft.sheets?.[0]?.regions || [] : [];

  // Available entities
  const allEntities = metadata?.entities || [];
  const baseEntity = allEntities.find((e: any) => e.id === currentDataset?.source.baseEntityId);
  const baseEntityRefFields = (baseEntity?.fields || []).filter((f: any) => f.type === 'reference');
  const datasetFields = currentDataset ? datasetFieldOptions(currentDataset, allEntities) : [];

  useEffect(() => {
    if (!appBar) return;
    appBar.setContent(
      <div className="grid-designer-bar-context">
        <span className="grid-designer-cell-address" title={`Row ${selectedCell.row + 1}, column ${selectedCell.col + 1}`}>
          {selectedColumnLabel}{selectedCell.row + 1}
        </span>
        {boundCellNotice && (
          <span
            className="grid-designer-binding-status"
            data-testid="bound-cell-notice"
            title={`${boundCellNotice} The binding takes precedence when the template is rendered.`}
          >
            <LinkIcon size={13} aria-hidden="true" />
            <span>Bound · {bindingLabel}</span>
          </span>
        )}
      </div>,
      boundCellNotice ? (
        <button type="button" className="app-statusbar-action" onClick={handleUnbindCell}>
          Unbind
        </button>
      ) : null
    );
    return appBar.clearContent;
  }, [
    appBar?.setContent,
    appBar?.clearContent,
    selectedCell,
    selectedColumnLabel,
    boundCellNotice,
    bindingLabel,
  ]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        minHeight: 0,
        overflow: 'hidden',
        backgroundColor: 'var(--bg)',
        color: 'var(--text-main)',
      }}
    >
      {/* ─── Top Navigation Bar ─── */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 'var(--space-2) var(--space-4)',
          borderBottom: 'var(--border-width) solid var(--border)',
          backgroundColor: 'var(--surface)',
          flexShrink: 0,
          gap: 'var(--space-4)',
        }}
      >
        {/* Left: Back & Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
          <button
            type="button"
            className="btn btn-ghost"
            // Back to Export Templates, with this template still selected (after asking, if there's unsaved work)
            onClick={() => confirmLeave() && navigate('/studio/export-templates', { state: { selectTemplateId: id } })}
            style={{ padding: 'var(--space-1) var(--space-2)' }}
            title="Back to Templates"
          >
            <ArrowLeft size={16} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <FileSpreadsheet size={18} style={{ color: 'var(--accent)' }} />
            <span style={{ fontWeight: 600, fontSize: 'var(--font-size-md)' }}>
              {template?.name || 'Grid Template Designer'}
            </span>
            {template?.draft?.kind === 'grid' && (
              <FileNameSetting
                value={(template.draft as any).filenameExpression}
                templateName={template.name}
                entityLabel={allEntities.find((e: any) => e.id === template.entityId)?.label}
                parameters={currentParameters}
                onChange={(filenameExpression) => {
                  setTemplate((prev) => (prev ? { ...prev, draft: { ...(prev.draft as any), filenameExpression } } : prev));
                  setHasUnsavedChanges(true);
                }}
              />
            )}
            {hasUnsavedChanges && (
              <span
                style={{
                  fontSize: 'var(--font-size-xs)',
                  color: 'var(--warning)',
                  backgroundColor: 'var(--warning-subtle)',
                  padding: 'var(--space-1) var(--space-2)',
                  borderRadius: 'var(--radius-control)',
                }}
              >
                Unsaved Changes
              </span>
            )}
          </div>
        </div>

        {/* Center: View Mode Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <div
            style={{
              display: 'inline-flex',
              backgroundColor: 'var(--surface-subtle)',
              padding: 'var(--space-1)',
              borderRadius: 'var(--radius-control)',
              border: 'var(--border-width) solid var(--border)',
            }}
          >
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'design' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => handleToggleViewMode('design')}
              style={{
                fontSize: 'var(--font-size-xs)',
                padding: 'var(--space-1) var(--space-3)',
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-1)',
              }}
            >
              <Edit3 size={13} />
              <span>Design View</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'preview' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => handleToggleViewMode('preview')}
              disabled={loadingPreviewData}
              style={{
                fontSize: 'var(--font-size-xs)',
                padding: 'var(--space-1) var(--space-3)',
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-1)',
              }}
            >
              <Eye size={13} />
              <span>{loadingPreviewData ? 'Loading Preview...' : 'Preview with Data'}</span>
            </button>
          </div>
        </div>

        {/* Right: Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setEditingChart(null);
              setShowChartEditor(true);
            }}
            disabled={viewMode === 'preview' || !template}
            title="Insert a new chart into the grid template"
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}
            data-testid="insert-chart-header-btn"
          >
            <BarChart3 size={14} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 'var(--font-size-sm)' }}>Insert Chart</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowStarterTemplates(true)}
            disabled={viewMode === 'preview' || !template}
            title="Choose a starter layout for this entity"
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}
          >
            <FileSpreadsheet size={14} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 'var(--font-size-sm)' }}>Starter Templates</span>
          </button>

          {id && template && (
            <ShareButton kind="export-template" sourceId={id} dirty={hasUnsavedChanges} onMessage={showNotification} />
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleDownloadPreview}
            disabled={previewing || !template}
            title="Download rendered preview XLSX"
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}
          >
            <Download size={14} />
            <span style={{ fontSize: 'var(--font-size-sm)' }}>
              {previewing ? 'Downloading...' : 'Download Preview'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSaveDraft}
            disabled={saving || viewMode === 'preview'}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}
          >
            <Save size={14} />
            <span style={{ fontSize: 'var(--font-size-sm)' }}>
              {saving ? 'Saving...' : 'Save Draft'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePublish}
            disabled={publishing || viewMode === 'preview'}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}
          >
            <Upload size={14} />
            <span style={{ fontSize: 'var(--font-size-sm)' }}>
              {publishing ? 'Publishing...' : 'Publish'}
            </span>
          </button>
        </div>
      </header>

      {/* ─── Main Workspace & Side Panel ─── */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, width: '100%', overflow: 'hidden' }}>
        {/* Left: Univer Spreadsheet Canvas */}
        <div
          style={{
            flex: 1,
            height: '100%',
            position: 'relative',
            backgroundColor: 'var(--bg)',
          }}
        >
          {loading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'var(--bg)',
                zIndex: 10,
                color: 'var(--text-muted)',
                fontSize: 'var(--font-size-sm)',
                gap: 'var(--space-2)',
              }}
            >
              <RefreshCw size={18} className="animate-spin" />
              <span>Loading template designer...</span>
            </div>
          )}
          <div
            ref={containerRef}
            style={{
              width: '100%',
              height: '100%',
              position: 'absolute',
              top: 0,
              left: 0,
            }}
          />
          {!nativeFloatDomActive && (
            <ChartOverlayCanvas
              charts={displayCharts}
              activeSheetId={activeSheetId}
              viewMode={viewMode}
              onEditChart={(chart) => {
                setEditingChart(chart);
                setShowChartEditor(true);
              }}
              onDeleteChart={handleDeleteChart}
              themeTokens={undefined}
              dataStore={chartDataStoreRef.current}
              gridMetrics={{
                scrollX: sheetScroll.scrollX,
                scrollY: sheetScroll.scrollY,
                gridLeft: gridBounds.gridLeft,
                gridTop: gridBounds.gridTop,
                gridWidth: gridBounds.gridWidth,
                gridHeight: gridBounds.gridHeight,
                getCellCoordinates,
              }}
              onForwardWheel={handleForwardWheel}
            />
          )}
        </div>

        {/* Right: Side Panel (Datasets, Fields, Regions) */}
        <aside
          style={{
            width: '400px',
            backgroundColor: 'var(--surface)',
            borderLeft: 'var(--border-width) solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
            zIndex: 5,
          }}
        >
          {/* Panel Tab Switcher */}
          <div
            style={{
              display: 'flex',
              borderBottom: 'var(--border-width) solid var(--border)',
              backgroundColor: 'var(--surface-subtle)',
            }}
          >
            <button
              type="button"
              className={`btn btn-ghost ${sidePanelTab === 'datasets' ? 'active' : ''}`}
              onClick={() => setSidePanelTab('datasets')}
              style={{
                flex: 1,
                borderBottom: sidePanelTab === 'datasets' ? 'var(--border-width) solid var(--accent)' : 'none',
                fontWeight: sidePanelTab === 'datasets' ? 600 : 400,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 'var(--space-1)',
                padding: 'var(--space-2)',
                borderRadius: 'var(--radius-none)',
              }}
            >
              <Database size={14} />
              <span style={{ fontSize: 'var(--font-size-xs)' }}>Datasets ({currentDatasets.length})</span>
            </button>
            <button
              type="button"
              className={`btn btn-ghost ${sidePanelTab === 'fields' ? 'active' : ''}`}
              onClick={() => setSidePanelTab('fields')}
              style={{
                flex: 1,
                borderBottom: sidePanelTab === 'fields' ? 'var(--border-width) solid var(--accent)' : 'none',
                fontWeight: sidePanelTab === 'fields' ? 600 : 400,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 'var(--space-1)',
                padding: 'var(--space-2)',
              }}
            >
              <Table size={14} />
              <span style={{ fontSize: 'var(--font-size-xs)' }}>Dataset Fields</span>
              <span style={{ display: 'none' }}>Entity Fields</span>
            </button>
            <button
              type="button"
              className={`btn btn-ghost ${sidePanelTab === 'regions' ? 'active' : ''}`}
              onClick={() => setSidePanelTab('regions')}
              style={{
                flex: 1,
                borderBottom: sidePanelTab === 'regions' ? 'var(--border-width) solid var(--accent)' : 'none',
                fontWeight: sidePanelTab === 'regions' ? 600 : 400,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 'var(--space-1)',
                padding: 'var(--space-2)',
              }}
            >
              <Layers size={14} />
              <span style={{ fontSize: 'var(--font-size-xs)' }}>Regions ({activeRegions.length})</span>
            </button>
            <button
              type="button"
              className={`btn btn-ghost ${sidePanelTab === 'charts' ? 'active' : ''}`}
              data-testid="charts-tab-btn"
              onClick={() => setSidePanelTab('charts')}
              style={{
                flex: 1,
                borderBottom: sidePanelTab === 'charts' ? 'var(--border-width) solid var(--accent)' : 'none',
                fontWeight: sidePanelTab === 'charts' ? 600 : 400,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 'var(--space-1)',
                padding: 'var(--space-2)',
              }}
            >
              <BarChart3 size={14} />
              <span style={{ fontSize: 'var(--font-size-xs)' }}>Charts ({currentCharts.length})</span>
            </button>
          </div>

          {/* Active Cell Status & Unbind Action */}
          <div
            style={{
              padding: 'var(--space-2) var(--space-3)',
              backgroundColor: 'var(--surface-subtle)',
              borderBottom: 'var(--border-width) solid var(--border)',
              fontSize: 'var(--font-size-xs)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Target Cell: </span>
              <strong>
                R{selectedCell.row + 1}:C{selectedCell.col + 1}
              </strong>
            </div>
            {activeBinding ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                <span
                  style={{
                    backgroundColor: 'var(--accent-subtle)',
                    color: 'var(--accent)',
                    padding: 'var(--space-1) var(--space-2)',
                    borderRadius: 'var(--radius-control)',
                  }}
                >
                  Bound
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleUnbindCell}
                  title="Unbind cell"
                  style={{ padding: 'var(--space-1)', color: 'var(--danger)' }}
                >
                  <Unlink size={12} />
                </button>
              </div>
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>Static</span>
            )}
          </div>

          {/* ─── TAB 1: Datasets Panel (Requirement 5) ─── */}
          {sidePanelTab === 'datasets' && (
            <div
              style={{
                padding: 'var(--space-3)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-3)',
                overflowY: 'auto',
                flex: 1,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)' }}>Template Datasets</span>
                <button
                  type="button"
                  data-testid="add-dataset-btn"
                  className="btn btn-secondary btn-sm"
                  onClick={handleCreateDataset}
                  style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}
                >
                  <Plus size={13} />
                  <span>New Dataset</span>
                </button>
              </div>

              {currentDatasets.length === 0 ? (
                <div style={{ padding: 'var(--space-4)', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)' }}>
                  No datasets defined yet. Click "New Dataset" to create one.
                </div>
              ) : (
                <>
                  {/* Dataset Selector / List */}
                  <select
                    className="input input-sm"
                    data-testid="dataset-select"
                    value={selectedDatasetId}
                    onChange={(e) => setSelectedDatasetId(e.target.value)}
                  >
                    {currentDatasets.map((ds) => (
                      <option key={ds.id} value={ds.id}>
                        {ds.name} ({ds.id})
                      </option>
                    ))}
                  </select>

                  {currentDataset && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', border: 'var(--border-width) solid var(--border)', padding: 'var(--space-3)', borderRadius: 'var(--radius-control)' }}>
                      {/* Name & Delete */}
                      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
                        <input
                          type="text"
                          className="input input-sm"
                          data-testid="dataset-name-input"
                          value={currentDataset.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleUpdateCurrentDataset((ds) => ({ ...ds, name: val }));
                          }}
                          placeholder="Dataset Name"
                          style={{ flex: 1 }}
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          data-testid="delete-dataset-btn"
                          onClick={() => handleDeleteDataset(currentDataset.id)}
                          title="Delete Dataset"
                          style={{ color: 'var(--danger)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {/* Base Entity */}
                      <div>
                        <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 500, color: 'var(--text-muted)' }}>
                          Base Entity
                        </label>
                        <select
                          className="input input-sm"
                          data-testid="dataset-base-entity-select"
                          value={currentDataset.source.baseEntityId}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleUpdateCurrentDataset((ds) => ({
                              ...ds,
                              source: { ...ds.source, baseEntityId: val, joins: [] },
                              fields: [],
                            }));
                          }}
                          style={{ width: '100%', marginTop: 'var(--space-1)' }}
                        >
                          {allEntities.map((ent: any) => (
                            <option key={ent.id} value={ent.id}>
                              {ent.label || ent.name} ({ent.id})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Joins Section (max 4) */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                            Joins ({(currentDataset.source.joins || []).length}/4)
                          </span>
                        </div>

                        {baseEntityRefFields.length > 0 && (currentDataset.source.joins || []).length < 4 && (
                          <div style={{ display: 'flex', gap: 'var(--space-1)', marginTop: 'var(--space-1)' }}>
                            <select
                              className="input input-sm"
                              data-testid="join-ref-field-select"
                              value={selectedRefFieldForJoin}
                              onChange={(e) => setSelectedRefFieldForJoin(e.target.value)}
                              style={{ flex: 1 }}
                            >
                              <option value="">Select Reference Field...</option>
                              {baseEntityRefFields.map((rf: any) => (
                                <option key={rf.id} value={rf.id}>
                                  {rf.label || rf.name} {' -> '} {rf.config?.targetEntityId}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              data-testid="add-join-btn"
                              disabled={!selectedRefFieldForJoin}
                              onClick={() => {
                                handleAddJoinFromRefField(selectedRefFieldForJoin);
                                setSelectedRefFieldForJoin('');
                              }}
                            >
                              Join
                            </button>
                          </div>
                        )}

                        {(currentDataset.source.joins || []).map((j, idx) => (
                          <div
                            key={j.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: 'var(--space-1) var(--space-2)',
                              backgroundColor: 'var(--surface-subtle)',
                              borderRadius: 'var(--radius-control)',
                              fontSize: 'var(--font-size-xs)',
                            }}
                          >
                            <span>
                              Join {idx + 1}: {j.name || j.referenceFieldId} ({j.targetEntityId})
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                handleUpdateCurrentDataset((ds) => ({
                                  ...ds,
                                  source: {
                                    ...ds.source,
                                    joins: (ds.source.joins || []).filter((item) => item.id !== j.id),
                                  },
                                }))
                              }
                              style={{ color: 'var(--danger)', padding: 2 }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Computed Columns */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                        <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                          Computed Columns
                        </span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                          <input
                            type="text"
                            placeholder="Column Name"
                            className="input input-sm"
                            data-testid="computed-col-name"
                            value={newComputedName}
                            onChange={(e) => setNewComputedName(e.target.value)}
                          />
                          <input
                            type="text"
                            placeholder="Expression (e.g. units * price)"
                            className="input input-sm"
                            data-testid="computed-col-expr"
                            value={newComputedExpr}
                            onChange={(e) => setNewComputedExpr(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            data-testid="add-computed-col-btn"
                            onClick={handleAddComputedColumn}
                            disabled={!newComputedName.trim() || !newComputedExpr.trim()}
                          >
                            + Add Computed Column
                          </button>
                        </div>

                        {(currentDataset.fields || [])
                          .filter((f) => Boolean(f.expression))
                          .map((f) => (
                            <div
                              key={f.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: 'var(--font-size-xs)',
                                padding: 'var(--space-1) var(--space-2)',
                                backgroundColor: 'var(--surface-subtle)',
                                borderRadius: 'var(--radius-control)',
                              }}
                            >
                              <div>
                                <strong>{f.name}</strong>: <code>{f.expression}</code>
                              </div>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() =>
                                  handleUpdateCurrentDataset((ds) => ({
                                    ...ds,
                                    fields: ds.fields.filter((item) => item.id !== f.id),
                                  }))
                                }
                                style={{ color: 'var(--danger)', padding: 2 }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                      </div>

                      <DatasetGroupingEditor dataset={currentDataset} fields={datasetFields} onChange={handleUpdateCurrentDataset} />

                      {/* Aggregates Section */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                        <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>Aggregates</span>
                        <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
                          <input
                            type="text"
                            placeholder="Name (e.g. total_output)"
                            className="input input-sm"
                            data-testid="aggregate-name"
                            value={newAggName}
                            onChange={(e) => setNewAggName(e.target.value)}
                            style={{ flex: 1 }}
                          />
                          <select
                            className="input input-sm"
                            data-testid="aggregate-fn"
                            value={newAggFn}
                            onChange={(e) => setNewAggFn(e.target.value as any)}
                            style={{ width: 'auto' }}
                          >
                            <option value="sum">SUM</option>
                            <option value="avg">AVG</option>
                            <option value="min">MIN</option>
                            <option value="max">MAX</option>
                            <option value="count">COUNT</option>
                            <option value="count_distinct">COUNT DISTINCT</option>
                          </select>
                        </div>
                        <input
                          type="text"
                          placeholder="Field (optional for count)"
                          className="input input-sm"
                          data-testid="aggregate-field"
                          value={newAggField}
                          onChange={(e) => setNewAggField(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          data-testid="add-aggregate-btn"
                          onClick={handleAddAggregate}
                          disabled={!newAggName.trim()}
                        >
                          + Add Aggregate
                        </button>

                        {(currentDataset.aggregates || []).map((agg) => (
                          <div
                            key={agg.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: 'var(--font-size-xs)',
                              padding: 'var(--space-1) var(--space-2)',
                              backgroundColor: 'var(--surface-subtle)',
                              borderRadius: 'var(--radius-control)',
                            }}
                          >
                            <span>
                              {(agg.fn || 'sum').toUpperCase()}({agg.fieldPath || '*'}) AS <strong>{agg.name}</strong>
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                handleUpdateCurrentDataset((ds) => ({
                                  ...ds,
                                  aggregates: (ds.aggregates || []).filter((a) => a.id !== agg.id),
                                }))
                              }
                              style={{ color: 'var(--danger)', padding: 'var(--space-1)' }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Template Parameters Section */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                        <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                          Parameters ({currentParameters.length})
                        </span>
                        <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
                          <input
                            type="text"
                            placeholder="Parameter Name"
                            className="input input-sm"
                            data-testid="param-name"
                            value={newParamName}
                            onChange={(e) => setNewParamName(e.target.value)}
                            style={{ flex: 1 }}
                          />
                          <select
                            className="input input-sm"
                            value={newParamType}
                            onChange={(e) => setNewParamType(e.target.value)}
                            style={{ width: 'auto' }}
                          >
                            <option value="text">Text</option>
                            <option value="number">Number</option>
                            <option value="date">Date</option>
                            <option value="date_range">Date Range</option>
                            <option value="boolean">Boolean</option>
                          </select>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)', fontSize: 'var(--font-size-xs)' }}>
                          <input
                            type="checkbox"
                            checked={newParamRequired}
                            onChange={(e) => setNewParamRequired(e.target.checked)}
                          />
                          <span>Required</span>
                        </label>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          data-testid="add-parameter-btn"
                          onClick={handleAddParameter}
                          disabled={!newParamName.trim()}
                        >
                          + Add Parameter
                        </button>

                        {currentParameters.map((p) => (
                          <div
                            key={p.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: 'var(--font-size-xs)',
                              padding: 'var(--space-1) var(--space-2)',
                              backgroundColor: 'var(--surface-subtle)',
                              borderRadius: 'var(--radius-control)',
                            }}
                          >
                            <span>
                              {p.name} ({p.type}) {p.required && '*'}
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                updateParametersInDraft(currentParameters.filter((item) => item.id !== p.id))
                              }
                              style={{ color: 'var(--danger)', padding: 2 }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <DatasetRowsEditor
                        dataset={currentDataset}
                        fields={datasetFields}
                        parameters={currentParameters}
                        onChange={handleUpdateCurrentDataset}
                      />

                      {/* Preview 50 Rows */}
                      <div style={{ marginTop: 'var(--space-2)', borderTop: 'var(--border-width) solid var(--border)', paddingTop: 'var(--space-2)' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          data-testid="preview-dataset-btn"
                          onClick={handlePreviewDataset}
                          disabled={previewLoading}
                          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--space-1)' }}
                        >
                          <Play size={13} />
                          <span>{previewLoading ? 'Loading Preview...' : 'Preview 50 Rows'}</span>
                        </button>

                        {previewRows && (
                          <div
                            data-testid="dataset-preview-table"
                            style={{
                              marginTop: 'var(--space-2)',
                              maxHeight: '180px',
                              overflowY: 'auto',
                              fontSize: 'var(--font-size-xs)',
                              border: 'var(--border-width) solid var(--border)',
                              borderRadius: 'var(--radius-control)',
                            }}
                          >
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                              <thead>
                                <tr style={{ backgroundColor: 'var(--surface-subtle)', textAlign: 'left' }}>
                                  {Object.keys(previewRows[0] || {}).map((k) => (
                                    <th key={k} style={{ padding: 'var(--space-1) var(--space-2)', borderBottom: '1px solid var(--border)' }}>
                                      {k}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {previewRows.slice(0, 10).map((row, rIdx) => (
                                  <tr key={rIdx} style={{ borderBottom: '1px solid var(--border)' }}>
                                    {Object.values(row).map((v: any, cIdx) => (
                                      <td key={cIdx} style={{ padding: 'var(--space-1) var(--space-2)' }}>
                                        {String(v ?? '')}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ─── TAB 2: Dataset Fields Panel (Replaces Entity Fields Panel) ─── */}
          {sidePanelTab === 'fields' && (
            <div
              style={{
                padding: 'var(--space-3)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-2)',
                overflowY: 'auto',
                flex: 1,
              }}
            >
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                Select a dataset and bind its fields or aggregate results to the active cell.
              </div>

              {currentDatasets.length > 0 && (
                <select
                  className="input input-sm"
                  data-testid="dataset-fields-selector"
                  value={selectedDatasetId}
                  onChange={(e) => setSelectedDatasetId(e.target.value)}
                >
                  {currentDatasets.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name}
                    </option>
                  ))}
                </select>
              )}

              {!currentDataset ? (
                <div style={{ padding: 'var(--space-4)', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No dataset available. Please create a dataset first.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  {/* Base entity fields */}
                  <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>
                    Entity & Joined Fields
                  </span>
                  {(baseEntity?.fields || []).map((f: any) => {
                    const label = f.label || f.name;
                    return (
                      <div
                        key={f.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: 'var(--space-2)',
                          backgroundColor: 'var(--surface)',
                          border: 'var(--border-width) solid var(--border)',
                          borderRadius: 'var(--radius-control)',
                          fontSize: 'var(--font-size-xs)',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 500 }}>{label}</div>
                          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)' }}>
                            {f.id} • {f.type}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            data-testid={`bind-cell-${f.id}`}
                            onClick={() => handleBindCellToDatasetField(currentDataset.id, f.id, label)}
                            style={{ fontSize: 'var(--font-size-xs)', padding: 'var(--space-1) var(--space-2)' }}
                          >
                            Bind Cell
                          </button>
                          {activeRegions.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleAddColumnToRegion(f.id, label, activeRegions[0].id)}
                              style={{ fontSize: 'var(--font-size-xs)', padding: 'var(--space-1) var(--space-2)' }}
                            >
                              + Region
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Computed columns */}
                  {(currentDataset.fields || [])
                    .filter((f) => Boolean(f.expression))
                    .map((f) => (
                      <div
                        key={f.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: 'var(--space-2)',
                          backgroundColor: 'var(--surface)',
                          border: 'var(--border-width) solid var(--border)',
                          borderRadius: 'var(--radius-control)',
                          fontSize: 'var(--font-size-xs)',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 500 }}>{f.name} (Computed)</div>
                          <div style={{ color: 'var(--text-muted)' }}>{f.expression}</div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          data-testid={`bind-cell-${f.id}`}
                          onClick={() => handleBindCellToDatasetField(currentDataset.id, f.id, f.name)}
                          style={{ fontSize: 'var(--font-size-xs)', padding: 'var(--space-1) var(--space-2)' }}
                        >
                          Bind Cell
                        </button>
                      </div>
                    ))}

                  <GroupedRowFields
                    dataset={currentDataset}
                    fields={datasetFields}
                    canAddToRegion={activeRegions.length > 0}
                    onAddToRegion={(fieldId, label) => handleAddColumnToRegion(fieldId, label, activeRegions[0].id)}
                  />

                  {/* Aggregates (KPI) */}
                  {(currentDataset.aggregates || []).map((agg) => (
                    <div
                      key={agg.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: 'var(--space-2)',
                        backgroundColor: 'var(--surface)',
                        border: 'var(--border-width) solid var(--accent)',
                        borderRadius: 'var(--radius-control)',
                        fontSize: 'var(--font-size-xs)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 500 }}>{agg.name} (KPI)</div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {agg.fn.toUpperCase()}({agg.fieldPath || '*'})
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        data-testid={`bind-kpi-${agg.id}`}
                        onClick={() => handleBindCellToAggregate(currentDataset.id, agg.id, agg.name)}
                        style={{ fontSize: 'var(--font-size-xs)', padding: 'var(--space-1) var(--space-2)' }}
                      >
                        Bind KPI Cell
                      </button>
                    </div>
                  ))}

                  {/* Parameters */}
                  {currentParameters.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: 'var(--space-2)',
                        backgroundColor: 'var(--surface)',
                        border: 'var(--border-width) solid var(--border)',
                        borderRadius: 'var(--radius-control)',
                        fontSize: 'var(--font-size-xs)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 500 }}>{p.name} (Param)</div>
                        <div style={{ color: 'var(--text-muted)' }}>{p.type}</div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        data-testid={`bind-param-${p.name}`}
                        onClick={() => handleBindCellToParameter(p.name, p.name)}
                        style={{ fontSize: 'var(--font-size-xs)', padding: 'var(--space-1) var(--space-2)' }}
                      >
                        Bind Param Cell
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ─── TAB 3: Regions Panel ─── */}
          {sidePanelTab === 'regions' && (
            <div
              style={{
                padding: 'var(--space-3)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-2)',
                overflowY: 'auto',
                flex: 1,
              }}
            >
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                Repeating regions dynamically expand rows downward during export.
              </div>

              {activeRegions.map((reg) => (
                <div
                  key={reg.id}
                  onClick={() => handleSelectRegion(reg)}
                  style={{
                    padding: 'var(--space-3)',
                    backgroundColor: 'var(--surface)',
                    border: 'var(--border-width) solid var(--border)',
                    borderRadius: 'var(--radius-control)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 'var(--space-2)',
                    fontSize: 'var(--font-size-xs)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{reg.displayLabel || reg.id}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>
                      Rows {reg.startRow + 1}–{reg.endRow + 1} • Cols {reg.startCol + 1}–{reg.endCol + 1}
                    </span>
                  </div>

                  <div>
                    <label style={{ color: 'var(--text-muted)' }}>Bound Dataset: </label>
                    <select
                      className="input input-sm"
                      data-testid="region-dataset-select"
                      value={reg.datasetId || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const { draft } = extractAndValidateGridDraft();
                        if (draft) {
                          const sheet = draft.sheets[0];
                          const target = (sheet.regions || []).find((r) => r.id === reg.id);
                          if (target) target.datasetId = val;
                          setTemplate((prev) => (prev ? { ...prev, draft } : prev));
                          setHasUnsavedChanges(true);
                        }
                      }}
                      style={{ width: '100%', marginTop: 2 }}
                    >
                      <option value="">Select Dataset...</option>
                      {currentDatasets.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span style={{ fontWeight: 500 }}>Mapped Columns ({reg.columns.length}):</span>
                    {reg.columns.map((c, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: 'var(--space-1) 0',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <span>Col {c.col + 1}:</span>
                        <span>{c.displayLabel || c.fieldId}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: CHARTS */}
          {sidePanelTab === 'charts' && (
            <div style={{ padding: 'var(--space-3)' }} data-testid="charts-panel-tab">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 'var(--space-3)',
                }}
              >
                <div>
                  <h4 style={{ margin: 0, fontSize: 'var(--font-size-sm)', fontWeight: 600 }}>Charts</h4>
                  <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                    {currentCharts.length} of {CHART_LIMITS.MAX_CHARTS_PER_TEMPLATE} charts
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  data-testid="insert-chart-panel-btn"
                  onClick={() => {
                    setEditingChart(null);
                    setShowChartEditor(true);
                  }}
                  disabled={currentCharts.length >= CHART_LIMITS.MAX_CHARTS_PER_TEMPLATE}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 'var(--space-1)',
                    fontSize: 'var(--font-size-xs)',
                    padding: 'var(--space-1) var(--space-2)',
                  }}
                >
                  <Plus size={14} />
                  <span>Add Chart</span>
                </button>
              </div>

              {currentCharts.length === 0 ? (
                <div
                  style={{
                    padding: 'var(--space-4)',
                    textAlign: 'center',
                    backgroundColor: 'var(--surface-subtle)',
                    borderRadius: 'var(--radius-md)',
                    border: 'var(--border-width) dashed var(--border)',
                    marginTop: 'var(--space-2)',
                  }}
                >
                  <BarChart3 size={28} style={{ color: 'var(--text-muted)', margin: '0 auto var(--space-2)' }} />
                  <p style={{ margin: '0 0 var(--space-1)', fontSize: 'var(--font-size-sm)', fontWeight: 500 }}>
                    No charts yet
                  </p>
                  <p
                    style={{
                      margin: '0 0 var(--space-3)',
                      fontSize: 'var(--font-size-xs)',
                      color: 'var(--text-muted)',
                      lineHeight: 1.4,
                    }}
                  >
                    Add bar, line, area, pie, donut or combo charts mapped to grid cell ranges or datasets.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setEditingChart(null);
                      setShowChartEditor(true);
                    }}
                    style={{ fontSize: 'var(--font-size-xs)' }}
                  >
                    + Insert First Chart
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  {currentCharts.map((chart) => {
                    const isRange = chart.source.kind === 'range';
                    return (
                      <div
                        key={chart.id}
                        data-testid={`chart-card-${chart.id}`}
                        style={{
                          padding: 'var(--space-3)',
                          backgroundColor: 'var(--surface-elevated, var(--surface))',
                          border: 'var(--border-width) solid var(--border)',
                          borderRadius: 'var(--radius-md)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 'var(--space-2)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-2)' }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)', marginBottom: 'var(--space-1)' }}>
                              <span
                                style={{
                                  textTransform: 'uppercase',
                                  fontSize: 'var(--font-size-xs)',
                                  fontWeight: 700,
                                  padding: 'var(--space-1) var(--space-2)',
                                  borderRadius: 'var(--radius-control)',
                                  backgroundColor: 'var(--accent-subtle)',
                                  color: 'var(--accent)',
                                }}
                              >
                                {chart.type}
                              </span>
                              <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>Sheet: {chart.anchor.sheetId}</span>
                            </div>
                            <strong
                              style={{
                                display: 'block',
                                fontSize: 'var(--font-size-sm)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={chart.title}
                            >
                              {chart.title}
                            </strong>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              data-testid={`panel-edit-chart-${chart.id}`}
                              title="Edit Chart"
                              onClick={() => {
                                setEditingChart(chart);
                                setShowChartEditor(true);
                              }}
                              style={{ padding: 'var(--space-1)' }}
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              data-testid={`panel-delete-chart-${chart.id}`}
                              title="Delete Chart"
                              onClick={() => handleDeleteChart(chart.id)}
                              style={{ padding: 'var(--space-1)', color: 'var(--danger)' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div
                          style={{
                            fontSize: 'var(--font-size-xs)',
                            color: 'var(--text-muted)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 'var(--space-1)',
                            paddingTop: 'var(--space-1)',
                            borderTop: 'var(--border-width) solid var(--border-subtle, var(--border))',
                          }}
                        >
                          <div>
                            <strong>Source: </strong>
                            {chart.source.kind === 'range'
                              ? `Range (${chart.source.sheetId}!${chart.source.categoryRange || ''})`
                              : `Dataset (${chart.source.datasetId})`}
                          </div>
                          <div>
                            <strong>Series: </strong>
                            {chart.source.series.length} series
                          </div>
                          <div>
                            <strong>Anchor: </strong>
                            R{chart.anchor.startRow + 1}:C{chart.anchor.startCol + 1} to R{chart.anchor.endRow + 1}:C{chart.anchor.endCol + 1}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {!appBar && (
        <footer className="grid-designer-statusbar">
          <div className="grid-designer-status-context">
            <span className="grid-designer-cell-address" title={`Row ${selectedCell.row + 1}, column ${selectedCell.col + 1}`}>
              {selectedColumnLabel}{selectedCell.row + 1}
            </span>
            {boundCellNotice && (
              <span
                className="grid-designer-binding-status"
                data-testid="bound-cell-notice"
                title={`${boundCellNotice} The binding takes precedence when the template is rendered.`}
              >
                <LinkIcon size={13} aria-hidden="true" />
                <span>Bound · {bindingLabel}</span>
                <button type="button" onClick={handleUnbindCell} aria-label="Unbind selected cell">
                  Unbind
                </button>
              </span>
            )}
          </div>
          <div
            className={`grid-designer-feedback ${notification ? `grid-designer-feedback-${notification.type}` : ''}`}
            data-testid="notification-toast"
            role={notification?.type === 'error' ? 'alert' : 'status'}
            aria-live={notification?.type === 'error' ? 'assertive' : 'polite'}
            aria-atomic="true"
          >
            {notification && (
              <>
                <span className="grid-designer-feedback-icon" aria-hidden="true">
                  {notification.type === 'success' ? <Check size={14} /> : <AlertCircle size={14} />}
                </span>
                <span className="grid-designer-feedback-message">{notification.message}</span>
                <button
                  type="button"
                  className="grid-designer-feedback-dismiss"
                  onClick={dismissNotification}
                  aria-label="Dismiss notification"
                >
                  <X size={14} />
                </button>
              </>
            )}
          </div>
        </footer>
      )}
      {showStarterTemplates && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="starter-template-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowStarterTemplates(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'var(--space-5)',
            backgroundColor: 'var(--overlay-bg)',
          }}
        >
          <div
            style={{
              width: 'min(760px, 100%)',
              maxHeight: '90vh',
              overflow: 'auto',
              color: 'var(--text)',
              backgroundColor: 'var(--surface)',
              border: 'var(--border-width) solid var(--border)',
              borderRadius: 'var(--radius-surface)',
              boxShadow: 'var(--shadow-xl)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 'var(--space-4)',
                padding: 'var(--space-5)',
                borderBottom: 'var(--border-width) solid var(--border)',
              }}
            >
              <div>
                <h2 id="starter-template-title" style={{ margin: 0, fontSize: 'var(--font-size-lg)' }}>
                  Choose a starter layout
                </h2>
                <p style={{ margin: 'var(--space-1) 0 0', color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
                  Applying replaces the current draft layout. Each is built from the fields of {(starterEntity as any)?.label || starterEntity?.name || 'this entity'} and can be changed afterward.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowStarterTemplates(false)}
                aria-label="Close starter templates"
              >
                <X size={16} />
              </button>
            </div>
            <h3 style={{ margin: 0, padding: 'var(--space-5) var(--space-5) 0', fontSize: 'var(--font-size-base)' }}>Built-in</h3>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                gap: 'var(--space-3)',
                padding: 'var(--space-2) var(--space-5) var(--space-5)',
              }}
            >
              {GRID_STARTER_TEMPLATES.map((starter) => {
                const Icon = {
                  summary: FileSpreadsheet,
                  register: Table,
                  checklist: CheckSquare,
                }[starter.id];
                return (
                  <button
                    key={starter.id}
                    type="button"
                    className="btn btn-secondary"
                    aria-label={`Apply ${starter.name} starter template`}
                    onClick={() => handleApplyStarterTemplate(starter.id)}
                    style={{
                      minHeight: 116,
                      padding: 'var(--space-4)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 'var(--space-3)',
                      textAlign: 'left',
                      whiteSpace: 'normal',
                    }}
                  >
                    <Icon size={18} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                        <strong>{starter.name}</strong>
                        {starter.category === 'interactive' && (
                          <span
                            style={{
                              fontSize: 'var(--font-size-xs)',
                              padding: '0 var(--space-2)',
                              borderRadius: 'var(--radius-control)',
                              backgroundColor: 'var(--accent-subtle)',
                              color: 'var(--accent)',
                              fontWeight: 600,
                            }}
                          >
                            Interactive
                          </span>
                        )}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', lineHeight: 1.5 }}>
                        {starter.description}
                      </span>
                      {starterEntity && (
                        <span style={{ fontSize: 'var(--font-size-xs)', lineHeight: 1.5 }}>{describeGridStarter(starterEntity, starter.id)}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {template && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)', padding: '0 var(--space-5) var(--space-5)' }}>
                <section aria-labelledby="shared-layouts-title" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <h3 id="shared-layouts-title" style={{ margin: 0, fontSize: 'var(--font-size-base)' }}>Shared</h3>
                  <SharedTemplateChooser
                    kind="export-template"
                    entities={metadata?.entities ?? []}
                    // The template's own entity becomes the one this export is for
                    fixedFor={(content) => (content.entityId ? { [content.entityId]: template.entityId } : {})}
                    emptyHint="No shared export templates yet. Save an export and choose Share to share its layout."
                    onUse={(used, name) => applyLayout(used.definition as GridExportTemplateDefinition, name, used.missingFields)}
                  />
                </section>
                <section aria-labelledby="my-layouts-title" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <h3 id="my-layouts-title" style={{ margin: 0, fontSize: 'var(--font-size-base)' }}>Mine</h3>
                  <MyExportLayouts entityId={template.entityId} currentId={id} onUse={(draft, name) => applyLayout(draft as GridExportTemplateDefinition, name)} />
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {showChartEditor && (
        <ChartEditorModal
          isOpen={showChartEditor}
          onClose={() => {
            setShowChartEditor(false);
            setEditingChart(null);
          }}
          onSave={handleSaveChart}
          initialChart={editingChart}
          datasets={currentDatasets}
          sheets={
            template?.draft?.kind === 'grid' && template.draft.sheets
              ? template.draft.sheets
              : [{ id: activeSheetId || 'sheet_0', name: 'Sheet 1', rowCount: 100, columnCount: 26, cells: {} }]
          }
          selectedRange={
            selectedRange
              ? {
                  sheetId: activeSheetId || 'sheet_0',
                  startRow: selectedRange.startRow,
                  startCol: selectedRange.startCol,
                  endRow: selectedRange.endRow,
                  endCol: selectedRange.endCol,
                }
              : undefined
          }
          themeTokens={undefined}
          sheetCellReader={handleSheetCellReader}
        />
      )}
    </div>
  );
}
