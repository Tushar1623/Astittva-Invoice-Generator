import React, { useEffect, useState } from 'react';
import { api, DESIGNATIONS, DESIGNATION_LABELS } from '../api';

function VisualTreeNode({
  node,
  canManage,
  expandSignal,
  dragSource,
  setDragSource,
  onDropOnNode,
  onAction,
}) {
  const [expanded, setExpanded] = useState(true);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (expandSignal.version > 0) {
      setExpanded(expandSignal.open);
    }
  }, [expandSignal]);

  const hasChildren = node.children && node.children.length > 0;
  const isDirectGm = node.reportingType === 'DIRECT_GM';
  const draggable = canManage && (node.nodeType === 'EMPLOYEE' || node.nodeType === 'POSITION');
  const droppable =
    canManage &&
    dragSource &&
    dragSource.id !== node.id &&
    ((dragSource.nodeType === 'EMPLOYEE' && ['GM', 'EMPLOYEE', 'POSITION'].includes(node.nodeType)) ||
      (dragSource.nodeType === 'POSITION' && node.nodeType === 'POSITION'));

  return (
    <div className={`vtree-branch ${isDirectGm ? 'direct-gm' : ''}`}>
      <div
        className={`vtree-card type-${node.nodeType} ${isDirectGm ? 'direct-gm' : ''} ${dragOver ? 'drag-over' : ''}`}
        draggable={draggable}
        onDragStart={(e) => {
          if (!draggable) return;
          e.stopPropagation();
          setDragSource(node);
        }}
        onDragEnd={() => {
          setDragSource(null);
          setDragOver(false);
        }}
        onDragOver={(e) => {
          if (droppable) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
          if (droppable) onDropOnNode(dragSource, node);
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <span className="badge info">{node.nodeType}</span>
          <span className={`badge ${node.status}`}>{node.status}</span>
        </div>

        <div style={{ fontWeight: 700, fontSize: 13, color: '#fff', lineHeight: 1.3 }}>{node.name}</div>
        <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
          {DESIGNATION_LABELS[node.designation] || node.designation}
        </div>
        <div className="muted" style={{ fontSize: 11 }}>
          {node.code}{node.positionCode ? ` · ${node.positionCode}` : ''}
        </div>

        {isDirectGm && (
          <div style={{ marginTop: 4 }}>
            <span className="badge VACANT">Direct GM{node.divisionName ? ` · ${node.divisionName}` : ''}</span>
          </div>
        )}

        {(node.nodeType === 'POSITION' || node.nodeType === 'DIVISION' || node.nodeType === 'COMPANY') && (
          <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
            Seats: <strong>{node.filledHeadcount ?? 0}</strong> / {node.approvedHeadcount ?? 1}
          </div>
        )}

        <div className="vtree-card-actions">
          {hasChildren && (
            <button className="secondary" onClick={() => setExpanded(!expanded)} title="Expand / Collapse">
              {expanded ? '−' : '+'} ({node.children.length})
            </button>
          )}
          {(node.nodeType === 'EMPLOYEE' || node.nodeType === 'GM') && (
            <button className="secondary" onClick={() => onAction('view', node)}>View</button>
          )}
          {canManage && ['COMPANY', 'GM', 'DIVISION', 'EMPLOYEE'].includes(node.nodeType) && (
            <button onClick={() => onAction('add-child', node)}>+ Child</button>
          )}
          {canManage && node.nodeType === 'POSITION' && (node.vacantCount ?? 0) > 0 && (
            <button onClick={() => onAction('assign', node)}>Assign</button>
          )}
          {canManage && ['DIVISION', 'POSITION', 'EMPLOYEE'].includes(node.nodeType) && (
            <button className="secondary" onClick={() => onAction('edit', node)}>Edit</button>
          )}
          {canManage && ['EMPLOYEE', 'POSITION'].includes(node.nodeType) && (
            <button className="secondary" onClick={() => onAction('move', node)}>Move</button>
          )}
        </div>
      </div>

      {expanded && hasChildren && (
        <div className="vtree-children">
          {node.children.map((child) => (
            <VisualTreeNode
              key={child.id}
              node={child}
              canManage={canManage}
              expandSignal={expandSignal}
              dragSource={dragSource}
              setDragSource={setDragSource}
              onDropOnNode={onDropOnNode}
              onAction={onAction}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function HierarchyPage({ token, userRole, onOpenEmployee }) {
  const [treeData, setTreeData] = useState(null);
  const [filters, setFilters] = useState({
    branchId: '',
    generalManagerId: '',
    divisionId: '',
    designation: '',
    vacantOnly: false,
    search: '',
  });
  const [zoom, setZoom] = useState(0.95);
  const [expandSignal, setExpandSignal] = useState({ open: true, version: 0 });
  const [dragSource, setDragSource] = useState(null);

  // Modals: 'confirm-move' | 'add-child' | 'assign' | 'edit' | 'move'
  const [modal, setModal] = useState(null);
  const [activeNode, setActiveNode] = useState(null);
  const [moveTarget, setMoveTarget] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const canManage = ['ADMIN', 'GENERAL_MANAGER'].includes(userRole);

  useEffect(() => {
    loadTree();
  }, [filters.branchId, filters.generalManagerId, filters.divisionId, filters.designation, filters.vacantOnly, token]);

  async function loadTree(e) {
    if (e) e.preventDefault();
    setError('');
    try {
      const qs = new URLSearchParams();
      if (filters.branchId) qs.set('branchId', filters.branchId);
      if (filters.generalManagerId) qs.set('generalManagerId', filters.generalManagerId);
      if (filters.divisionId) qs.set('divisionId', filters.divisionId);
      if (filters.designation) qs.set('designation', filters.designation);
      if (filters.vacantOnly) qs.set('vacantOnly', 'true');
      if (filters.search.trim()) qs.set('search', filters.search.trim());
      const res = await api(`/organization/tree?${qs.toString()}`, { token });
      setTreeData(res);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleDropOnNode(source, target) {
    setActiveNode(source);
    setMoveTarget(target);
    setForm({
      reportingType: target.nodeType === 'GM' && source.designation !== 'MANAGER' ? 'DIRECT_GM' : 'STANDARD',
      allowCrossDivision: false,
      reason: 'Reorganized via Visual Tree drag & drop',
    });
    setModal('confirm-move');
  }

  function handleNodeAction(action, node) {
    setError('');
    setMsg('');
    if (action === 'view') {
      if (node.nodeType === 'EMPLOYEE' || node.nodeType === 'GM') {
        onOpenEmployee(node.entityId);
      }
      return;
    }

    setActiveNode(node);
    if (action === 'add-child') {
      if (node.nodeType === 'GM') {
        setForm({ childKind: 'DIVISION', divisionName: '', divisionCode: '', description: '' });
      } else if (node.nodeType === 'DIVISION') {
        setForm({ childKind: 'POSITION', positionName: '', designation: 'MANAGER', approvedHeadcount: 1 });
      } else {
        setForm({
          childKind: 'EMPLOYEE',
          name: '',
          email: '',
          mobile: '',
          designation: node.designation === 'MANAGER' ? 'SALES_EXECUTIVE' : 'TELECALLER',
          branchId: node.branchId || treeData?.branches?.[0]?._id || '',
          divisionId: node.divisionId || '',
          reportingTo: node.nodeType === 'EMPLOYEE' || node.nodeType === 'GM' ? node.entityId : '',
        });
      }
      setModal('add-child');
    } else if (action === 'assign') {
      setForm({ employeeId: '', remarks: 'Assigned from Visual Tree' });
      setModal('assign');
    } else if (action === 'edit') {
      if (node.nodeType === 'POSITION') {
        setForm({ positionName: node.name, approvedHeadcount: node.approvedHeadcount || 1 });
      } else if (node.nodeType === 'DIVISION') {
        setForm({ divisionName: node.name, divisionCode: node.designation, generalManagerId: node.generalManagerId || '' });
      } else if (node.nodeType === 'EMPLOYEE') {
        const emp = node.assignedEmployees?.[0] || {};
        setForm({ name: emp.name || node.name, email: emp.email || '', mobile: emp.mobile || '' });
      }
      setModal('edit');
    } else if (action === 'move') {
      setForm({ targetKey: '', reportingType: 'STANDARD', allowCrossDivision: false, reason: 'Reassigned from Visual Tree' });
      setModal('move');
    }
  }

  async function confirmMove(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/organization/tree/reassign', {
        method: 'POST',
        token,
        body: JSON.stringify({
          sourceType: activeNode.nodeType,
          sourceId: activeNode.entityId,
          targetType: moveTarget.nodeType,
          targetId: moveTarget.entityId,
          reportingType: form.reportingType,
          allowCrossDivision: form.allowCrossDivision,
          reason: form.reason,
        }),
      });
      setMsg(`Moved ${activeNode.name} under ${moveTarget.name}.`);
      setModal(null);
      loadTree();
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitModal(e) {
    e.preventDefault();
    setError('');
    try {
      if (modal === 'add-child') {
        if (form.childKind === 'DIVISION') {
          await api('/divisions', {
            method: 'POST',
            token,
            body: JSON.stringify({
              divisionName: form.divisionName,
              divisionCode: form.divisionCode,
              branchId: activeNode.branchId,
              generalManagerId: activeNode.entityId,
              description: form.description,
            }),
          });
        } else if (form.childKind === 'POSITION') {
          await api('/positions', {
            method: 'POST',
            token,
            body: JSON.stringify({
              positionName: form.positionName,
              designation: form.designation,
              branchId: activeNode.branchId,
              generalManagerId: activeNode.generalManagerId || undefined,
              divisionId: activeNode.divisionId || undefined,
              approvedHeadcount: Number(form.approvedHeadcount) || 1,
            }),
          });
        } else {
          await api('/employees', {
            method: 'POST',
            token,
            body: JSON.stringify({
              name: form.name,
              email: form.email,
              mobile: form.mobile,
              designation: form.designation,
              branchId: form.branchId,
              generalManagerId: activeNode.generalManagerId || undefined,
              divisionId: form.divisionId || undefined,
              reportingTo: form.reportingTo || undefined,
              autoCreatePosition: true,
            }),
          });
        }
        setMsg('Child node created.');
      } else if (modal === 'assign') {
        await api(`/positions/${activeNode.entityId}/assign`, {
          method: 'POST',
          token,
          body: JSON.stringify({ employeeId: form.employeeId, remarks: form.remarks }),
        });
        setMsg('Existing employee assigned to position.');
      } else if (modal === 'edit') {
        if (activeNode.nodeType === 'POSITION') {
          await api(`/positions/${activeNode.entityId}`, { method: 'PUT', token, body: JSON.stringify(form) });
        } else if (activeNode.nodeType === 'DIVISION') {
          await api(`/divisions/${activeNode.entityId}`, { method: 'PUT', token, body: JSON.stringify(form) });
        } else if (activeNode.nodeType === 'EMPLOYEE') {
          await api(`/employees/${activeNode.entityId}`, { method: 'PUT', token, body: JSON.stringify(form) });
        }
        setMsg('Node updated.');
      } else if (modal === 'move') {
        const [targetType, targetId] = String(form.targetKey || '').split(':');
        if (!targetType || !targetId) return setError('Select a target parent node');
        await api('/organization/tree/reassign', {
          method: 'POST',
          token,
          body: JSON.stringify({
            sourceType: activeNode.nodeType,
            sourceId: activeNode.entityId,
            targetType,
            targetId,
            reportingType: form.reportingType,
            allowCrossDivision: form.allowCrossDivision,
            reason: form.reason,
          }),
        });
        setMsg('Node reassigned.');
      }
      setModal(null);
      loadTree();
    } catch (err) {
      setError(err.message);
    }
  }

  const branches = treeData?.branches || [];
  const divisions = treeData?.divisions || [];
  const employees = treeData?.employees || [];
  const positions = treeData?.positions || [];
  const gms = employees.filter((e) => e.designation === 'GENERAL_MANAGER');

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Visual Organizational Tree Builder</h1>
          <p className="muted">
            Interactive n-ary org tree · Drag &amp; drop nodes to reassign · Dotted amber line = Direct Reporting to GM
          </p>
        </div>
        <div className="actions-row">
          <button className="secondary sm" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}>Zoom −</button>
          <button className="secondary sm" onClick={() => setZoom(0.75)}>Fit</button>
          <button className="secondary sm" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}>Zoom +</button>
          <button className="secondary sm" onClick={() => setExpandSignal((s) => ({ open: true, version: s.version + 1 }))}>Expand All</button>
          <button className="secondary sm" onClick={() => setExpandSignal((s) => ({ open: false, version: s.version + 1 }))}>Collapse All</button>
        </div>
      </div>

      <section className="panel wide" style={{ marginBottom: 14 }}>
        <form onSubmit={loadTree} className="tree-toolbar">
          <input
            placeholder="Search employee or position..."
            style={{ width: 200, marginTop: 0 }}
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
          <select style={{ width: 'auto', marginTop: 0 }} value={filters.branchId} onChange={(e) => setFilters({ ...filters, branchId: e.target.value, divisionId: '' })}>
            <option value="">All Branches</option>
            {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
          <select style={{ width: 'auto', marginTop: 0 }} value={filters.generalManagerId} onChange={(e) => setFilters({ ...filters, generalManagerId: e.target.value, divisionId: '' })}>
            <option value="">All GMs</option>
            {gms.map((g) => <option key={g._id} value={g._id}>{g.name}</option>)}
          </select>
          <select style={{ width: 'auto', marginTop: 0 }} value={filters.divisionId} onChange={(e) => setFilters({ ...filters, divisionId: e.target.value })}>
            <option value="">All Divisions</option>
            {divisions.map((d) => <option key={d._id} value={d._id}>{d.divisionName}</option>)}
          </select>
          <select style={{ width: 'auto', marginTop: 0 }} value={filters.designation} onChange={(e) => setFilters({ ...filters, designation: e.target.value })}>
            <option value="">All Designations</option>
            {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={filters.vacantOnly} onChange={(e) => setFilters({ ...filters, vacantOnly: e.target.checked })} />
            <span>Vacant Only</span>
          </label>
          <button type="submit" className="sm">Search</button>
        </form>
      </section>

      {error && <p className="error">{error}</p>}
      {msg && <p className="success">{msg}</p>}

      <div className="tree-canvas-wrap">
        {!treeData?.tree ? (
          <p className="muted">Loading Visual Organizational Tree...</p>
        ) : (
          <div className="tree-zoom-stage" style={{ transform: `scale(${zoom})` }}>
            <div className="vtree">
              <VisualTreeNode
                node={treeData.tree}
                canManage={canManage}
                expandSignal={expandSignal}
                dragSource={dragSource}
                setDragSource={setDragSource}
                onDropOnNode={handleDropOnNode}
                onAction={handleNodeAction}
              />
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Drag & Drop */}
      {modal === 'confirm-move' && activeNode && moveTarget && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>Confirm Reporting / Position Change</h2>
            <p className="muted">
              Move <strong>{activeNode.name}</strong> ({activeNode.code}) under <strong>{moveTarget.name}</strong> ({moveTarget.code})?
            </p>
            <form onSubmit={confirmMove}>
              {activeNode.nodeType === 'EMPLOYEE' && (moveTarget.nodeType === 'GM' || moveTarget.nodeType === 'EMPLOYEE') && (
                <>
                  <label>Reporting Type
                    <select value={form.reportingType} onChange={(e) => setForm({ ...form, reportingType: e.target.value })}>
                      <option value="STANDARD">Standard Reporting</option>
                      <option value="DIRECT_GM">Direct Reporting to GM (keeps original division)</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={form.allowCrossDivision} onChange={(e) => setForm({ ...form, allowCrossDivision: e.target.checked })} />
                    <span>Allow cross-division reporting</span>
                  </label>
                </>
              )}
              <label>Reason for History Log<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></label>
              <div className="actions-row" style={{ marginTop: 14 }}>
                <button type="submit">Confirm &amp; Save</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Child / Assign / Edit / Move Modals */}
      {modal && modal !== 'confirm-move' && activeNode && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>
              {modal === 'add-child' && `Add Child under ${activeNode.name}`}
              {modal === 'assign' && `Assign Existing Employee to ${activeNode.code}`}
              {modal === 'edit' && `Edit ${activeNode.name}`}
              {modal === 'move' && `Move / Reassign ${activeNode.name}`}
            </h2>
            <form onSubmit={submitModal}>
              {modal === 'add-child' && form.childKind === 'DIVISION' && (
                <>
                  <label>Division Name *<input value={form.divisionName} onChange={(e) => setForm({ ...form, divisionName: e.target.value })} required /></label>
                  <label>Division Code *<input value={form.divisionCode} onChange={(e) => setForm({ ...form, divisionCode: e.target.value.toUpperCase() })} required /></label>
                  <label>Description<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                </>
              )}
              {modal === 'add-child' && form.childKind === 'POSITION' && (
                <>
                  <label>Position Name *<input value={form.positionName} onChange={(e) => setForm({ ...form, positionName: e.target.value })} required /></label>
                  <label>Designation *
                    <select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                      {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                  </label>
                  <label>Approved Headcount<input type="number" min="1" value={form.approvedHeadcount} onChange={(e) => setForm({ ...form, approvedHeadcount: e.target.value })} required /></label>
                </>
              )}
              {modal === 'add-child' && form.childKind === 'EMPLOYEE' && (
                <>
                  <label>Employee Name *<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                  <label>Email *<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
                  <label>Mobile *<input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} required /></label>
                  <label>Designation *
                    <select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                      {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                  </label>
                  <label>Branch *
                    <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} required>
                      <option value="">Select Branch</option>
                      {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                    </select>
                  </label>
                </>
              )}
              {modal === 'assign' && (
                <>
                  <label>Select Existing Employee *
                    <select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} required>
                      <option value="">Choose Employee</option>
                      {employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.name} ({emp.employeeId})</option>)}
                    </select>
                  </label>
                  <label>Remarks<input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></label>
                </>
              )}
              {modal === 'edit' && activeNode.nodeType === 'POSITION' && (
                <>
                  <label>Position Name<input value={form.positionName} onChange={(e) => setForm({ ...form, positionName: e.target.value })} required /></label>
                  <label>Approved Headcount<input type="number" min="1" value={form.approvedHeadcount} onChange={(e) => setForm({ ...form, approvedHeadcount: e.target.value })} required /></label>
                </>
              )}
              {modal === 'edit' && activeNode.nodeType === 'DIVISION' && (
                <>
                  <label>Division Name<input value={form.divisionName} onChange={(e) => setForm({ ...form, divisionName: e.target.value })} required /></label>
                  <label>Division Code<input value={form.divisionCode} onChange={(e) => setForm({ ...form, divisionCode: e.target.value.toUpperCase() })} required /></label>
                  <label>Assigned GM
                    <select value={form.generalManagerId} onChange={(e) => setForm({ ...form, generalManagerId: e.target.value })}>
                      <option value="">Unassigned</option>
                      {gms.map((g) => <option key={g._id} value={g._id}>{g.name}</option>)}
                    </select>
                  </label>
                </>
              )}
              {modal === 'edit' && activeNode.nodeType === 'EMPLOYEE' && (
                <>
                  <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                  <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
                  <label>Mobile<input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} required /></label>
                </>
              )}
              {modal === 'move' && (
                <>
                  <label>Target Parent Node *
                    <select value={form.targetKey} onChange={(e) => setForm({ ...form, targetKey: e.target.value })} required>
                      <option value="">Select Target</option>
                      {activeNode.nodeType === 'EMPLOYEE' && (
                        <>
                          {gms.map((g) => <option key={`GM:${g._id}`} value={`GM:${g._id}`}>GM: {g.name}</option>)}
                          {employees.filter((emp) => emp._id !== activeNode.entityId).map((emp) => (
                            <option key={`EMPLOYEE:${emp._id}`} value={`EMPLOYEE:${emp._id}`}>Employee: {emp.name} ({DESIGNATION_LABELS[emp.designation]})</option>
                          ))}
                          {positions.map((p) => (
                            <option key={`POSITION:${p._id}`} value={`POSITION:${p._id}`}>Position: {p.positionId} · {p.positionName}</option>
                          ))}
                        </>
                      )}
                      {activeNode.nodeType === 'POSITION' &&
                        positions.filter((p) => p._id !== activeNode.entityId).map((p) => (
                          <option key={`POSITION:${p._id}`} value={`POSITION:${p._id}`}>Position: {p.positionId} · {p.positionName}</option>
                        ))}
                    </select>
                  </label>
                  {activeNode.nodeType === 'EMPLOYEE' && (
                    <label>Reporting Type
                      <select value={form.reportingType} onChange={(e) => setForm({ ...form, reportingType: e.target.value })}>
                        <option value="STANDARD">Standard Reporting</option>
                        <option value="DIRECT_GM">Direct Reporting to GM</option>
                      </select>
                    </label>
                  )}
                  <label>Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></label>
                </>
              )}
              <div className="actions-row" style={{ marginTop: 14 }}>
                <button type="submit">Save</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
