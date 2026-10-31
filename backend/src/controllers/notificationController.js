const prisma = require('../services/prisma');

/**
 * GET /notifications?format=full&limit=30&unread=1 - the signed-in user's notifications plus the unread count.
 * Without ?format=full the response is a bare array (the applicant dashboard relies on that).
 */
async function getNotifications(req, res) {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 200);
  try {
    const where = { userId: req.user.id, ...(req.query.unread ? { isRead: false } : {}) };
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit }),
      prisma.notification.count({ where: { userId: req.user.id, isRead: false } })
    ]);
    if (req.query.format === 'full') return res.json({ items, unread });
    return res.json(items);
  } catch (error) {
    console.error('Fetch notifications error:', error);
    return res.status(500).json({ error: 'Failed to retrieve notifications.' });
  }
}

/** PATCH /notifications/:id/read */
async function markAsRead(req, res) {
  const { id } = req.params;
  try {
    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification) return res.status(404).json({ error: 'Notification not found.' });
    if (notification.userId !== req.user.id) return res.status(403).json({ error: 'Access denied.' });
    const updated = await prisma.notification.update({ where: { id }, data: { isRead: true } });
    return res.json({ message: 'Notification marked as read.', notification: updated });
  } catch (error) {
    console.error('Update notification error:', error);
    return res.status(500).json({ error: 'Failed to update notification.' });
  }
}

/** POST /notifications/read-all */
async function markAllAsRead(req, res) {
  try {
    const { count } = await prisma.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true } });
    return res.json({ message: 'All notifications marked as read.', count });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update notifications.' });
  }
}

module.exports = { getNotifications, markAsRead, markAllAsRead };
