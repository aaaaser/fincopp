import { Router } from 'express';
import {
  addSavingsContributionController,
  cancelSavingsContributionController,
  createSavingsGoalController,
  deleteSavingsGoalController,
  editSavingsContributionController,
  getSavingsGoalDetailController,
  listSavingsGoalsController,
  purchaseSavingsGoalController,
  restoreSavingsGoalController,
  updateSavingsGoalController,
  updateSavingsGoalStatusController,
} from '../controllers/savings.controller';

const router = Router();

router.get('/savings-goals', listSavingsGoalsController);
router.post('/savings-goals', createSavingsGoalController);
router.patch('/savings-goals/contributions/:contributionId', editSavingsContributionController);
router.post(
  '/savings-goals/contributions/:contributionId/cancel',
  cancelSavingsContributionController
);
router.get('/savings-goals/:id', getSavingsGoalDetailController);
router.patch('/savings-goals/:id', updateSavingsGoalController);
router.patch('/savings-goals/:id/status', updateSavingsGoalStatusController);
router.post('/savings-goals/:id/contributions', addSavingsContributionController);
router.post('/savings-goals/:id/purchase', purchaseSavingsGoalController);
router.delete('/savings-goals/:id', deleteSavingsGoalController);
router.post('/savings-goals/:id/restore', restoreSavingsGoalController);

export default router;
