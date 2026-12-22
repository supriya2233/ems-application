import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../components/common/PageHeader'
import Button from '../components/common/Button'
import Modal from '../components/common/Modal'
import EmployeePicker from '../components/common/EmployeePicker'
import SearchBar from '../components/common/SearchBar'
import Badge from '../components/common/Badge'
import DataTable from '../components/common/DataTable'
import {
  getDocuments,
  createDocument,
  updateDocument,
  deleteDocument,
} from '../services/documentService'
import { useConfirm, useToast } from '../components/common/feedbackContext'
import { useLiveRefresh } from '../components/live/liveEventsContext'
import { expiryInfo, safeFileUrl } from '../utils/documents'
import { useAuth } from '../components/auth/authContext'

const initialForm = {
  documentId: '',
  employeeId: '',
  employeeName: '',
  documentName: '',
  documentType: 'Other',
  issueDate: '',
  expiryDate: '',
  status: 'Active',
  fileName: '',
  fileUrl: '',
  notes: '',
}

const documentTypes = [
  'Offer Letter',
  'Employment Contract',
  'Identity Proof',
  'Address Proof',
  'Education Certificate',
  'Experience Letter',
  'Payslip',
  'Other',
]

const statusOptions = [
  'Active',
  'Expired',
  'Pending Verification',
]

function Documents() {
  const canEdit = useAuth().can('documents.write')
  const confirm = useConfirm()
  const toast = useToast()

  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [showModal, setShowModal] = useState(false)
  const [editingDocument, setEditingDocument] = useState(null)
  const [viewDocument, setViewDocument] = useState(null)

  const [form, setForm] = useState(initialForm)
  const [saving, setSaving] = useState(false)

  const loadDocuments = async () => {
    try {
      setLoading(true)
      setError('')

      const data = await getDocuments()
      setDocuments(data)
    } catch (err) {
      setError(err.message || 'Failed to load documents')
    } finally {
      setLoading(false)
    }
  }

  // The nightly expiry check and other tabs update this page.
  const refreshKey = useLiveRefresh(['documents', 'employees'])
  const [searchParams] = useSearchParams()
  const focusId = searchParams.get('focus')
  const [verifyingId, setVerifyingId] = useState(null)

  useEffect(() => {
    loadDocuments()
  }, [refreshKey])

  // Coming from Approvals (?focus=id): show that row.
  useEffect(() => {
    if (loading || !focusId) return
    requestAnimationFrame(() => {
      globalThis.document.getElementById(`document-${focusId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  }, [loading, focusId])

  const handleVerify = async (record) => {
    setVerifyingId(record._id)
    try {
      const updated = await updateDocument(record._id, { status: 'Active' })
      setDocuments((current) => current.map((item) => (item._id === updated._id ? updated : item)))
      toast.success(`“${record.documentName}” verified`)
    } catch (err) {
      toast.error(err.message || 'Could not verify the document')
    } finally {
      setVerifyingId(null)
    }
  }

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase()

    return documents.filter((document) => {
      const matchesSearch =
        !query ||
        document.documentId?.toLowerCase().includes(query) ||
        document.employeeId?.toLowerCase().includes(query) ||
        document.employeeName?.toLowerCase().includes(query) ||
        document.documentName?.toLowerCase().includes(query) ||
        document.documentType?.toLowerCase().includes(query)

      const matchesType =
        typeFilter === 'All' ||
        document.documentType === typeFilter

      const matchesStatus =
        statusFilter === 'All' ||
        document.status === statusFilter

      return matchesSearch && matchesType && matchesStatus
    })
  }, [documents, search, typeFilter, statusFilter])

  const summary = useMemo(() => {
    return {
      total: documents.length,

      active: documents.filter(
        (document) => document.status === 'Active',
      ).length,

      pending: documents.filter(
        (document) =>
          document.status === 'Pending Verification',
      ).length,

      expired: documents.filter(
        (document) => document.status === 'Expired',
      ).length,
    }
  }, [documents])

  const openAddModal = () => {
    setEditingDocument(null)

    setForm({
      ...initialForm,
    })

    setShowModal(true)
  }

  const openEditModal = (document) => {
    setEditingDocument(document)

    setForm({
      documentId: document.documentId || '',
      employeeId: document.employeeId || '',
      employeeName: document.employeeName || '',
      documentName: document.documentName || '',
      documentType: document.documentType || 'Other',

      issueDate: document.issueDate
        ? new Date(document.issueDate)
            .toISOString()
            .split('T')[0]
        : '',

      expiryDate: document.expiryDate
        ? new Date(document.expiryDate)
            .toISOString()
            .split('T')[0]
        : '',

      status: document.status || 'Active',
      fileName: document.fileName || '',
      fileUrl: document.fileUrl || '',
      notes: document.notes || '',
    })

    setShowModal(true)
  }

  const closeModal = () => {
    if (saving) return

    setShowModal(false)
    setEditingDocument(null)
    setForm(initialForm)
  }

  // The server copies the employee's name and department on save;
  // they are mirrored here so the form shows them straight away.
  const handleEmployeeChange = (employee) => {
    setForm((current) => ({
      ...current,
      employeeId: employee?.employeeId || '',
      employeeName: employee?.name || '',
    }))
  }

  const handleChange = (event) => {
    const { name, value } = event.target

    setForm((current) => ({
      ...current,
      [name]: value,
    }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    try {
      setSaving(true)
      setError('')

      if (editingDocument) {
        const updated = await updateDocument(
          editingDocument._id,
          form,
        )

        setDocuments((current) =>
          current.map((document) =>
            document._id === updated._id
              ? updated
              : document,
          ),
        )
      } else {
        const created = await createDocument(form)

        setDocuments((current) => [created, ...current])
      }

      closeModal()
    } catch (err) {
      setError(
        err.message || 'Failed to save document',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (document) => {
    const confirmed = await confirm({
      title: 'Delete document?',
      message: `"${document.documentName}" for ${document.employeeName} will be permanently removed.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    })

    if (!confirmed) return

    try {
      setError('')

      await deleteDocument(document._id)

      setDocuments((current) =>
        current.filter(
          (item) => item._id !== document._id,
        ),
      )

      toast.success('Document deleted')
    } catch (err) {
      setError(
        err.message || 'Failed to delete document',
      )
    }
  }

  const getStatusVariant = (status) => {
    switch (status) {
      case 'Active':
        return 'success'
      case 'Pending Verification':
        return 'warning'
      case 'Expired':
        return 'danger'
      default:
        return 'neutral'
    }
  }

  return (
    <div className="page-container documents-page">
      <PageHeader
        title="Documents"
        subtitle="Manage and track employee documents."
        actions={
          canEdit && (
            <Button onClick={openAddModal}>
              + Add Document
            </Button>
          )
        }
      />

      {error && (
        <div className="ui-alert ui-alert-error">
          {error}
        </div>
      )}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-card-label">
            Total Documents
          </div>

          <div className="stat-card-value">
            {summary.total}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">
            Active
          </div>

          <div className="stat-card-value">
            {summary.active}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">
            Pending Verification
          </div>

          <div className="stat-card-value">
            {summary.pending}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">
            Expired
          </div>

          <div className="stat-card-value">
            {summary.expired}
          </div>
        </div>
      </div>

      <div className="ui-card">
        <div className="ui-card-header">
          <div>
            <h2>Employee Documents</h2>

            <p>
              Record each document’s details and a link to the file,
              then track verification and expiry.
            </p>
          </div>
        </div>

        <div className="recruitment-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search documents or employees..."
          />

          <select
            className="ui-select"
            aria-label="Filter by document type"
            value={typeFilter}
            onChange={(event) =>
              setTypeFilter(event.target.value)
            }
          >
            <option value="All">All Types</option>

            {documentTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          <select
            className="ui-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value)
            }
          >
            <option value="All">All Statuses</option>

            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="ui-loading">
            Loading documents...
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="ui-empty-state">
            <div className="ui-empty-state-title">
              No documents found
            </div>

            <div className="ui-empty-state-description">
              Add a document to start managing employee records.
            </div>
          </div>
        ) : (
          <DataTable
            caption="Employee documents"
            data={filteredDocuments}
            getRowProps={(document) => ({
              id: `document-${document._id}`,
              className: document._id === focusId ? 'document-row-focus' : undefined,
            })}
            columns={[
              {
                key: 'documentName',
                label: 'Document',
                sortable: true,
                render: (document) => (
                  <>
                    <div className="table-primary">{document.documentName}</div>
                    <div className="table-secondary">{document.documentId}</div>
                  </>
                ),
              },
              {
                key: 'employeeName',
                label: 'Employee',
                sortable: true,
                render: (document) => (
                  <>
                    <div className="table-primary">{document.employeeName}</div>
                    <div className="table-secondary">{document.employeeId}</div>
                  </>
                ),
              },
              { key: 'documentType', label: 'Type', sortable: true },
              {
                key: 'issueDate',
                label: 'Issue Date',
                sortable: true,
                sortValue: (document) => (document.issueDate ? new Date(document.issueDate).getTime() : null),
                render: (document) => (document.issueDate ? new Date(document.issueDate).toLocaleDateString() : '—'),
              },
              {
                key: 'expiryDate',
                label: 'Expiry Date',
                sortable: true,
                sortValue: (document) => (document.expiryDate ? new Date(document.expiryDate).getTime() : null),
                render: (document) => {
                  const expiry = expiryInfo(document.expiryDate)
                  return (
                    <>
                      {document.expiryDate ? new Date(document.expiryDate).toLocaleDateString() : '—'}
                      {expiry.text && (
                        <div className={`document-expiry document-expiry-${expiry.state}`}>{expiry.text}</div>
                      )}
                    </>
                  )
                },
              },
              {
                key: 'status',
                label: 'Status',
                sortable: true,
                render: (document) => <Badge variant={getStatusVariant(document.status)}>{document.status}</Badge>,
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (document) => (
                  <div className="table-actions">
                    {canEdit && document.status === 'Pending Verification' && (
                      <Button size="small" loading={verifyingId === document._id} onClick={() => handleVerify(document)}>
                        Verify
                      </Button>
                    )}
                    <Button variant="secondary" size="small" onClick={() => setViewDocument(document)} aria-label={`View ${document.documentName}`}>
                      View
                    </Button>
                    {canEdit && (
                      <>
                        <Button variant="secondary" size="small" onClick={() => openEditModal(document)} aria-label={`Edit ${document.documentName}`}>
                          Edit
                        </Button>
                        <Button variant="danger" size="small" onClick={() => handleDelete(document)} aria-label={`Delete ${document.documentName}`}>
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </div>

      {showModal && (
        <Modal
          title={
            editingDocument
              ? 'Edit Document'
              : 'Add Document'
          }
          onClose={closeModal}
        >
          <form
            className="ui-form"
            onSubmit={handleSubmit}
          >
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="documentId">Document ID</label>
                <output id="documentId" className="form-static">
                  {editingDocument ? form.documentId : 'Assigned automatically'}
                </output>
              </div>

              <div className="form-group">
                <label htmlFor="employee-picker">Employee</label>
                <EmployeePicker
                  id="employee-picker"
                  value={form.employeeId}
                  onChange={handleEmployeeChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="document-documentName">Document Name</label>

                <input
                  id="document-documentName"
                  name="documentName"
                  value={form.documentName}
                  onChange={handleChange}
                  required
                  placeholder="Employment Contract"
                />
              </div>

              <div className="form-group">
                <label htmlFor="document-documentType">Document Type</label>

                <select
                  id="document-documentType"
                  name="documentType"
                  value={form.documentType}
                  onChange={handleChange}
                >
                  {documentTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="document-status">Status</label>

                <select
                  id="document-status"
                  name="status"
                  value={form.status}
                  onChange={handleChange}
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="document-issueDate">Issue Date</label>

                <input
                  id="document-issueDate"
                  type="date"
                  name="issueDate"
                  value={form.issueDate}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label htmlFor="document-expiryDate">Expiry Date</label>

                <input
                  id="document-expiryDate"
                  type="date"
                  name="expiryDate"
                  value={form.expiryDate}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label htmlFor="document-fileName">File Name</label>

                <input
                  id="document-fileName"
                  name="fileName"
                  value={form.fileName}
                  onChange={handleChange}
                  placeholder="employment-contract.pdf"
                />
              </div>

              <div className="form-group">
                <label htmlFor="document-fileUrl">File URL</label>

                <input
                  id="document-fileUrl"
                  name="fileUrl"
                  value={form.fileUrl}
                  onChange={handleChange}
                  placeholder="Optional file location"
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="document-notes">Notes</label>

              <textarea
                  id="document-notes"
                name="notes"
                value={form.notes}
                onChange={handleChange}
                rows="4"
                placeholder="Additional document notes..."
              />
            </div>

            <div className="modal-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={closeModal}
                disabled={saving}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingDocument
                    ? 'Update Document'
                    : 'Add Document'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {viewDocument && (
        <Modal
          title="Document Details"
          onClose={() => setViewDocument(null)}
        >
          <div className="detail-grid">
            <div>
              <span className="detail-label">
                Document ID
              </span>

              <strong>
                {viewDocument.documentId}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                Document Name
              </span>

              <strong>
                {viewDocument.documentName}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                Employee
              </span>

              <strong>
                {viewDocument.employeeName}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                Employee ID
              </span>

              <strong>
                {viewDocument.employeeId}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                Document Type
              </span>

              <strong>
                {viewDocument.documentType}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                Status
              </span>

              <Badge
                variant={getStatusVariant(
                  viewDocument.status,
                )}
              >
                {viewDocument.status}
              </Badge>
            </div>

            <div>
              <span className="detail-label">
                Issue Date
              </span>

              <strong>
                {viewDocument.issueDate
                  ? new Date(
                      viewDocument.issueDate,
                    ).toLocaleDateString()
                  : '—'}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                Expiry Date
              </span>

              <strong>
                {viewDocument.expiryDate
                  ? new Date(
                      viewDocument.expiryDate,
                    ).toLocaleDateString()
                  : '—'}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                File Name
              </span>

              <strong>
                {viewDocument.fileName || '—'}
              </strong>
            </div>

            <div>
              <span className="detail-label">
                File link
              </span>

              <strong>
                {safeFileUrl(viewDocument.fileUrl) ? (
                  <a
                    href={safeFileUrl(viewDocument.fileUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open {viewDocument.fileName || 'document'}
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </a>
                ) : viewDocument.fileUrl ? (
                  'Link is not a valid web address'
                ) : (
                  'No link saved'
                )}
              </strong>
            </div>
          </div>

          <div className="detail-notes">
            <span className="detail-label">
              Notes
            </span>

            <p>
              {viewDocument.notes ||
                'No notes available.'}
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}

export default Documents