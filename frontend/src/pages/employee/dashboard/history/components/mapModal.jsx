import React from 'react';

import LocationMap from '../../../../../components/locationMap';
import Modal from '../../../../../components/Modal';
import { Button } from '../../../../../components/ui';

const MapModal = ({
  showMapModal,
  setShowMapModal,
  selectedLocation,
  locationType,
  filteredRecords,
}) => {
  const locationLabels = {
    checkIn: 'Check-in',
    checkOut: 'Check-out',
    recessStart: 'Break Start',
    recessEnd: 'Break End',
  };

  return (
    <Modal
      isOpen={Boolean(showMapModal && selectedLocation)}
      onClose={() => setShowMapModal(false)}
      title={`${locationLabels[locationType] || 'Attendance'} Location`}
      size="2xl"
    >
      <LocationMap
        checkInLocation={
          locationType === 'checkIn' || locationType === 'recessStart' ? selectedLocation : {}
        }
        checkOutLocation={
          locationType === 'checkOut' || locationType === 'recessEnd' ? selectedLocation : {}
        }
        isLocationPermissionGranted={true}
        requestLocation={() => {}}
        checkInTime={
          locationType === 'checkIn'
            ? filteredRecords.find(r => r.checkInLocation === selectedLocation)?.checkInTime
            : null
        }
        checkOutTime={
          locationType === 'checkOut'
            ? filteredRecords.find(r => r.checkOutLocation === selectedLocation)?.checkOutTime
            : null
        }
        deviceLocation={{}}
      />
      <div className="mt-4 flex justify-end border-t border-light-border pt-3 dark:border-dark-border">
        <Button variant="secondary" onClick={() => setShowMapModal(false)}>
          Close
        </Button>
      </div>
    </Modal>
  );
};

export default MapModal;
