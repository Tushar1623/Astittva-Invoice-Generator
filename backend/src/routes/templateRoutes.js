const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getInvoicesCollection } = require('../config/db');
const { createTemplatesAndItemsService } = require('../modules/invoicing/templatesAndItems');

const router = express.Router();
const service = createTemplatesAndItemsService();

// ---- TEMPLATES ----
router.get('/templates', requireAuth, async (req, res, next) => {
  try {
    const status = req.query.status === 'ALL' ? null : (req.query.status || 'ACTIVE');
    const templates = await service.listTemplates({ status });
    res.json({ success: true, templates });
  } catch (err) {
    next(err);
  }
});

router.get('/templates/:id', requireAuth, async (req, res, next) => {
  try {
    const template = await service.getTemplate(req.params.id, req.query.version);
    res.json({ success: true, template });
  } catch (err) {
    next(err);
  }
});

router.post('/templates', requireAdmin, async (req, res, next) => {
  try {
    const template = await service.createTemplate(req.body, req.user?.email || 'admin');
    res.status(201).json({ success: true, template });
  } catch (err) {
    next(err);
  }
});

router.patch('/templates/:id', requireAdmin, async (req, res, next) => {
  try {
    const template = await service.updateTemplate(req.params.id, {
      expectedVersion: req.body?.version,
      changes: req.body?.changes || req.body,
      updatedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, template });
  } catch (err) {
    next(err);
  }
});

router.post('/templates/:id/duplicate', requireAdmin, async (req, res, next) => {
  try {
    const template = await service.duplicateTemplate(req.params.id, {
      name: req.body?.name,
      createdBy: req.user?.email || 'admin',
    });
    res.status(201).json({ success: true, template });
  } catch (err) {
    next(err);
  }
});

const setDefaultHandler = async (req, res, next) => {
  try {
    const template = await service.setDefaultTemplate(req.params.id, {
      updatedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, template });
  } catch (err) {
    next(err);
  }
};
router.post('/templates/:id/set-default', requireAdmin, setDefaultHandler);
router.post('/templates/:id/default', requireAdmin, setDefaultHandler);

router.post('/templates/:id/archive', requireAdmin, async (req, res, next) => {
  try {
    const template = await service.archiveTemplate(req.params.id, {
      updatedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, template });
  } catch (err) {
    next(err);
  }
});

// ---- ITEMS (MATERIALS LIBRARY - PER PROJECT) ----
router.get('/items', requireAuth, async (req, res, next) => {
  try {
    const items = await service.listItems({
      projectName: req.query.projectName || '',
      activeOnly: req.query.activeOnly === 'true',
    });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
});

router.get('/items/:id', requireAuth, async (req, res, next) => {
  try {
    const item = await service.getItem(req.params.id);
    res.json({ success: true, item });
  } catch (err) {
    next(err);
  }
});

router.post('/items', requireAdmin, async (req, res, next) => {
  try {
    const item = await service.createItem(req.body, req.user?.email || 'admin');
    res.status(201).json({ success: true, item });
  } catch (err) {
    next(err);
  }
});

router.patch('/items/:id', requireAdmin, async (req, res, next) => {
  try {
    const item = await service.updateItem(req.params.id, {
      expectedVersion: req.body?.version,
      changes: req.body?.changes || req.body,
      updatedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, item });
  } catch (err) {
    next(err);
  }
});

router.post('/items/:id/deactivate', requireAdmin, async (req, res, next) => {
  try {
    const item = await service.deactivateItem(req.params.id, {
      updatedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, item });
  } catch (err) {
    next(err);
  }
});

router.delete('/items/:id', requireAdmin, async (req, res, next) => {
  try {
    const result = await service.deleteItem(req.params.id, {
      checkUsedFn: async (itemId) => {
        const count = await getInvoicesCollection().countDocuments({
          $or: [
            { 'templateSnapshot.lineItemDefaults.itemId': String(itemId) },
            { 'lineItems.itemId': String(itemId) },
          ],
        });
        return count > 0;
      },
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
